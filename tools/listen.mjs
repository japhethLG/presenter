// Listening for verses, on a recording: the transcript the app would hear,
// piece by piece, and the references it would suggest. For trying the speech
// model on real sermons before a service (docs/roadmap.md, 9, "The
// experiment"). It cuts and reads the sound as the app does
// (apps/web/src/listen/speech.ts), with the same model, run natively.
//
// usage: node tools/listen.mjs <recording> [--bible <zefania.xml>] [--model <id>] [--language en] [--threads 4]
//   any sound file macOS's afconvert reads (mp3, m4a, wav…); prints
//   "[12:34] text" a piece, "  → John 3:16" for each suggestion, and a count
//   at the end. With a Bible (Zefania XML, as the app imports), verses quoted
//   without their reference are found too, in its words. --model is a model
//   of apps/web/listen.json (omni-300m when not given: omni-1b, whisper-base…),
//   or a folder with an Omnilingual model.int8.onnx and tokens.txt;
//   --language is Whisper's (en, tl), which it is told rather than guessing.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env, pipeline } from "@huggingface/transformers";
import * as ort from "onnxruntime-node";
import { Hearing } from "../packages/core/src/hearing.ts";
import { BOOK_NAMES, openBible, readZefania } from "../packages/core/src/openBible.ts";
import { VerseIndex } from "../packages/core/src/quoted.ts";
import { formatRef } from "../packages/core/src/scripture.ts";
import { KJV_VERSES } from "../packages/core/test/fixtures/kjvVerses.ts";
import { decode, normalize, Pieces, RATE, readTokens } from "../apps/web/src/listen/speech.ts";
import { catalog, listenFiles } from "./listen-files.mjs";

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const threads = Number(option("--threads")) || 4;
const recording = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!recording) {
  console.error("usage: node tools/listen.mjs <recording> [--bible <zefania.xml>] [--model <id>] [--language en] [--threads 4]");
  process.exit(2);
}

/** 16 kHz mono samples of any recording afconvert reads. */
function sound(file) {
  const dir = mkdtempSync(join(tmpdir(), "presenter-listen-"));
  try {
    execFileSync("afconvert", ["-f", "WAVE", "-d", `LEI16@${RATE}`, "-c", "1", file, join(dir, "x.wav")]);
    const b = readFileSync(join(dir, "x.wav"));
    let o = 12;
    while (o < b.length) {
      const id = b.toString("ascii", o, o + 4);
      const n = b.readUInt32LE(o + 4);
      if (id === "data") {
        const s = new Float32Array(Math.floor(n / 2));
        for (let i = 0; i < s.length; i++) s[i] = b.readInt16LE(o + 8 + i * 2) / 32768;
        return s;
      }
      o += 8 + n + (n & 1);
    }
    throw new Error("no sound in it");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
const read = await reader(option("--model"));
const bible = option("--bible") && openBible(readZefania(readFileSync(option("--bible"), "utf8")));
const books = bible ? bible.books : KJV_VERSES.map((chapters, i) => ({ number: i + 1, name: BOOK_NAMES.en[i][0], abbrev: BOOK_NAMES.en[i][1], chapters }));
const index = bible && new VerseIndex(books.flatMap((b) => bible.bookVerses(b.number)));
const hearing = new Hearing(books, index);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const samples = sound(recording);
const pieces = [];
const cutter = new Pieces((p) => pieces.push(p));
for (let i = 0; i < samples.length; i += RATE / 10) cutter.push(samples.subarray(i, i + RATE / 10));
cutter.flush();

let found = 0;
let busy = 0;
for (const piece of pieces) {
  const t = performance.now();
  const text = await read(piece.sound);
  busy += performance.now() - t;
  console.log(`[${clock(piece.start)}] ${text}`);
  for (const s of hearing.add(text, piece.start)) {
    const p = s.passage;
    const ref = formatRef({ book: p.book, ...p.from }, books) + (p.to.verse !== p.from.verse || p.to.chapter !== p.from.chapter ? `-${p.to.verse}` : "");
    console.log(`  → ${ref}  (${s.kind}: "${s.words}")`);
    found++;
  }
}
const seconds = samples.length / RATE;
console.log(
  `\n${clock(seconds)} of sound, ${pieces.length} pieces, ${found} suggestions; the model took ${(busy / 1000).toFixed(0)} s (${((busy / 1000 / seconds) * 100).toFixed(1)}% of the time, ${threads} threads)`,
);
