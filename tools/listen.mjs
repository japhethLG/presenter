// Listening for verses, on a recording: the transcript the app would hear,
// piece by piece, and the references it would suggest. For trying the speech
// model on real sermons before a service (docs/roadmap.md, 9, "The
// experiment"). It cuts and reads the sound as the app does
// (apps/web/src/listen/speech.ts), with the same model, run natively.
//
// usage: node tools/listen.mjs <recording> [--bible <zefania.xml>] [--model <id>] [--language en] [--threads 4] [--key <key.json>]
//        node tools/listen.mjs --replay <its output> [--bible <zefania.xml>] [--key <key.json>]
//   any sound file macOS's afconvert reads (mp3, m4a, wav…); prints
//   "[12:34] text" a piece, "  → John 3:16" for each suggestion, and a count
//   at the end. With a Bible (Zefania XML, as the app imports), verses quoted
//   without their reference are found too, in its words. --model is a model
//   of apps/web/listen.json (omni-300m when not given: omni-1b, whisper-base…),
//   or a folder with an Omnilingual model.int8.onnx and tokens.txt;
//   --language is Whisper's (en, tl), which it is told rather than guessing.
//   --replay hears an earlier run's transcript again, without the model: for
//   changes to what's made of the words (packages/core spoken.ts, quoted.ts,
//   hearing.ts). --key scores the suggestions against an answer key
//   (tools/listen-key.mjs): the references to show found, those missed, and
//   suggestions the key hasn't.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { env, pipeline } from "@huggingface/transformers";
import * as ort from "onnxruntime-node";
import { Hearing } from "../packages/core/src/hearing.ts";
import { BOOK_NAMES, openBible, readZefania } from "../packages/core/src/openBible.ts";
import { VerseIndex } from "../packages/core/src/quoted.ts";
import { formatRef, parsePassage } from "../packages/core/src/scripture.ts";
import { KJV_VERSES } from "../packages/core/test/fixtures/kjvVerses.ts";
import { decode, normalize, Pieces, RATE, readTokens } from "../apps/web/src/listen/speech.ts";
import { catalog, listenFiles } from "./listen-files.mjs";
import { sound } from "./sound.mjs";

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const threads = Number(option("--threads")) || 4;
const recording = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const replay = option("--replay");
if (!recording && !replay) {
  console.error("usage: node tools/listen.mjs <recording> [--bible <zefania.xml>] [--model <id>] [--language en] [--threads 4]");
  process.exit(2);
}

/** The model's reading of one piece of sound: its text. */
async function reader(asked = "omni-300m") {
  const model = catalog.models.find((m) => m.id === asked);
  const dir = model ? await listenFiles(model.id) : asked;
  if (model?.family === "whisper") {
    // Transformers.js on ONNX Runtime for Node, from the files fetched, never from the internet
    env.allowRemoteModels = false;
    env.localModelPath = join(dir, "..");
    const asr = await pipeline("automatic-speech-recognition", model.folder, { device: "cpu", dtype: model.dtype === "quantized" ? "q8" : model.dtype });
    const language = option("--language") ?? "en";
    return async (sound) => (await asr(sound, { language, task: "transcribe" })).text.trim();
  }
  const tokens = readTokens(readFileSync(join(dir, "tokens.txt"), "utf8"));
  const session = await ort.InferenceSession.create(join(dir, "model.int8.onnx"), { intraOpNumThreads: threads });
  return async (sound) => {
    const out = await session.run({ x: new ort.Tensor("float32", normalize(sound), [1, sound.length]) });
    const logits = out[session.outputNames[0]];
    return decode(logits.data, logits.dims[1], tokens);
  };
}
const bible = option("--bible") && openBible(readZefania(readFileSync(option("--bible"), "utf8")));
const books = bible ? bible.books : KJV_VERSES.map((chapters, i) => ({ number: i + 1, name: BOOK_NAMES.en[i][0], abbrev: BOOK_NAMES.en[i][1], chapters }));
const index = bible && new VerseIndex(books.flatMap((b) => bible.bookVerses(b.number)));
const hearing = new Hearing(books, index);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const refOf = (p) => formatRef({ book: p.book, ...p.from }, books) + (p.to.verse !== p.from.verse || p.to.chapter !== p.from.chapter ? `-${p.to.verse}` : "");

/** Each piece's start and text: read by the model, or from an earlier run's output. */
async function* heard() {
  if (replay) {
    for (const line of readFileSync(replay, "utf8").split("\n")) {
      const m = /^\[(\d+(?::\d+)+)\] ?(.*)$/.exec(line);
      if (m) yield { start: m[1].split(":").reduce((s, n) => s * 60 + Number(n), 0), text: m[2] };
    }
    return;
  }
  const read = await reader(option("--model"));
  const samples = sound(recording);
  const pieces = [];
  const cutter = new Pieces((p) => pieces.push(p));
  for (let i = 0; i < samples.length; i += RATE / 10) cutter.push(samples.subarray(i, i + RATE / 10));
  cutter.flush();
  let busy = 0;
  for (const piece of pieces) {
    const t = performance.now();
    const text = await read(piece.sound);
    busy += performance.now() - t;
    yield { start: piece.start, text };
  }
  const seconds = samples.length / RATE;
  console.log(`\n${clock(seconds)} of sound, ${pieces.length} pieces; the model took ${(busy / 1000).toFixed(0)} s (${((busy / 1000 / seconds) * 100).toFixed(1)}% of the time, ${threads} threads)`);
}

const suggestions = [];
for await (const { start, text } of heard()) {
  console.log(`[${clock(start)}] ${text}`);
  for (const s of hearing.add(text, start)) {
    console.log(`  → ${refOf(s.passage)}  (${s.kind}: "${s.words}")`);
    suggestions.push({ ...s, at: start });
  }
}
console.log(`${suggestions.length} suggestions`);

// against the answer key: a reference counts as found if a suggestion of it (or overlapping it) came from 45 s before to 90 s after
if (option("--key")) {
  const key = JSON.parse(readFileSync(option("--key"), "utf8"));
  const span = (p) => [p.from.chapter * 1000 + p.from.verse, p.to.chapter * 1000 + p.to.verse];
  const overlaps = (a, b) => a.book === b.book && span(a)[0] <= span(b)[1] && span(b)[0] <= span(a)[1];
  const events = key.events.map((e) => ({ ...e, passage: parsePassage(e.ref, books) })).filter((e) => e.passage && e.kind !== "book");
  const near = (s, e) => overlaps(s.passage, e.passage) && s.at >= e.at - 45 && s.at <= e.end + 90;
  const missed = events.filter((e) => e.show && !suggestions.some((s) => near(s, e)));
  const wrong = suggestions.filter((s) => !events.some((e) => near(s, e)));
  const shown = events.filter((e) => e.show);
  const others = events.filter((e) => !e.show);
  console.log(`\nagainst ${option("--key")} (${key.model}):`);
  console.log(`  to show: ${shown.length - missed.length} of ${shown.length} found`);
  for (const e of missed) console.log(`    missed ${clock(e.at)} ${e.ref} (${e.kind}: "${e.said}")`);
  console.log(`  in passing (quoted, alluded to): ${others.filter((e) => suggestions.some((s) => near(s, e))).length} of ${others.length} found`);
  console.log(`  suggestions the key hasn't: ${wrong.length}`);
  for (const s of wrong) console.log(`    ${clock(s.at)} ${refOf(s.passage)} (${s.kind}: "${s.words}")`);
}
