// Listening for verses, on a recording: the transcript the app would hear,
// piece by piece, and the references it would suggest. For trying the speech
// model on real sermons before a service (docs/roadmap.md, 9, "The
// experiment"). It cuts and reads the sound as the app does
// (packages/listen/src/speech.ts), with the same model, run natively.
//
// usage: node tools/dev/listen.mjs <recording> [--bible <zefania.xml>] [--model <id>] [--threads 4] [--key <key.json>]
//        node tools/dev/listen.mjs --replay <its output> [--bible <zefania.xml>] [--key <key.json>]
//   any sound file macOS's afconvert reads (mp3, m4a, wav…); prints
//   "[12:34] text" a piece, "  → John 3:16" for each suggestion, and a count
//   at the end. With a Bible (Zefania XML, as the app imports), verses quoted
//   without their reference are found too, in its words. --model is a model
//   of packages/listen/models.json (omni-300m when not given: omni-1b, nemotron-en),
//   or a folder with an Omnilingual model.int8.onnx and tokens.txt;
//   --replay hears an earlier run's transcript again, without the model: for
//   changes to what's made of the words (packages/core spoken.ts, quoted.ts,
//   hearing.ts). --key scores the suggestions against an answer key
//   (tools/dev/listen-key.mjs): the references to show found, those missed, and
//   suggestions the key hasn't.
//   --stream hears the recording as the app does while the speaker speaks:
//   the piece going on read early every 1.5 s (speech.ts EarlyReading), each
//   reading taking --pace seconds per second of sound (the model's in a page
//   on an M4 when not given), so each suggestion has the time it would come;
//   with --key, how long after each reference was said, and whether, after
//   autopilot's --wait (2 s), it was on the output before the speaker had
//   finished with it.
//   --save <file.jsonl>: what the model heard, each reading as it came, for
//   --events <file.jsonl>: heard again without the model, with this tree's
//   rules (Hearing, Following, autopilot), timings as they were.
//   --autopilot: what autopilot puts on the screen (apps/web/src/operator/listening/
//   autopilot.ts, useAutopilot.ts), and when, from its suggestions and
//   following the passage it shows; --quotes: verses quoted shown too.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as ort from "onnxruntime-node";
import { Following } from "../../packages/core/src/following.ts";
import { Hearing } from "../../packages/core/src/hearing.ts";
import { BOOK_NAMES, openBible, readZefania } from "../../packages/core/src/openBible.ts";
import { VerseIndex } from "../../packages/core/src/quoted.ts";
import {
  formatRef,
  parsePassage,
  passageRef,
  passageVerses,
  versesAfter,
} from "../../packages/core/src/scripture.ts";
import {
  AUTOPILOT,
  decide,
  inPassage,
  worthShowing,
} from "../../apps/web/src/operator/listening/autopilot.ts";
import { KJV_VERSES } from "../../packages/core/test/fixtures/kjvVerses.ts";
import {
  decodeWords,
  EarlyReading,
  heldBack,
  normalize,
  Pieces,
  RATE,
  readTokens,
} from "../../packages/listen/src/speech.ts";
import { Transducer } from "../../packages/listen/src/transducer.ts";
import { catalog, listenFiles } from "./listen-files.mjs";
import { sound } from "./sound.mjs";

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const threads = Number(option("--threads")) || 4;
const recording = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const replay = option("--replay");
const stream = args.includes("--stream");
/** Seconds between early readings (as listen/worker.ts). */
const EARLY = 1.5;
if (!recording && !replay && !option("--events")) {
  console.error(
    "usage: node tools/dev/listen.mjs <recording> [--bible <zefania.xml>] [--model <id>] [--threads 4]",
  );
  process.exit(2);
}

/** The model's reading of one piece of sound: its text. */
async function reader(asked = "omni-300m") {
  const model = catalog.models.find((m) => m.id === asked);
  const dir = model ? await listenFiles(model.id) : asked;
  const tokens = readTokens(readFileSync(join(dir, "tokens.txt"), "utf8"));
  const session = await ort.InferenceSession.create(join(dir, "model.int8.onnx"), {
    intraOpNumThreads: threads,
  });
  return async (sound) => {
    const out = await session.run({
      x: new ort.Tensor("float32", normalize(sound), [1, sound.length]),
    });
    const logits = out[session.outputNames[0]];
    const words = decodeWords(logits.data, logits.dims[1], tokens);
    return { text: words.map((w) => w.word).join(" "), words };
  };
}
const bible = option("--bible") && openBible(readZefania(readFileSync(option("--bible"), "utf8")));
const books = bible
  ? bible.books
  : KJV_VERSES.map((chapters, i) => ({
      number: i + 1,
      name: BOOK_NAMES.en[i][0],
      abbrev: BOOK_NAMES.en[i][1],
      chapters,
    }));
const index = bible && new VerseIndex(books.flatMap((b) => bible.bookVerses(b.number)));
const hearing = new Hearing(books, index);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const refOf = (p) =>
  formatRef({ book: p.book, ...p.from }, books) +
  (p.to.verse !== p.from.verse || p.to.chapter !== p.from.chapter ? `-${p.to.verse}` : "");

/** Each piece's start and text: read by the model, or from an earlier run's output. */
async function* heard() {
  if (option("--events")) {
    for (const line of readFileSync(option("--events"), "utf8").split("\n"))
      if (line) yield JSON.parse(line);
    return;
  }
  if (replay) {
    for (const line of readFileSync(replay, "utf8").split("\n")) {
      const m = /^\[(\d+(?::\d+)+)\] ?(.*)$/.exec(line);
      if (m) yield { start: m[1].split(":").reduce((s, n) => s * 60 + Number(n), 0), text: m[2] };
    }
    return;
  }
  const model = catalog.models.find((m) => m.id === option("--model"));
  if (model?.family === "transducer") {
    yield* transduced(model, sound(recording));
    return;
  }
  const read = await reader(option("--model"));
  const samples = sound(recording);
  if (stream) {
    yield* streamed(read, samples);
    return;
  }
  const pieces = [];
  const cutter = new Pieces((p) => pieces.push(p));
  for (let i = 0; i < samples.length; i += RATE / 10)
    cutter.push(samples.subarray(i, i + RATE / 10));
  cutter.flush();
  let busy = 0;
  for (const piece of pieces) {
    const t = performance.now();
    const { text } = await read(piece.sound);
    busy += performance.now() - t;
    yield { start: piece.start, text, final: true };
  }
  const seconds = samples.length / RATE;
  console.log(
    `\n${clock(seconds)} of sound, ${pieces.length} pieces; the model took ${(busy / 1000).toFixed(0)} s (${((busy / 1000 / seconds) * 100).toFixed(1)}% of the time, ${threads} threads)`,
  );
}

/**
 * As the app hears it, speaking: 0.1 s of sound at a time; each piece read
 * whole when the speaker pauses, and the piece going on read early every 1.5 s
 * from its last settled word, each reading
 * finishing `pace` later. `when`: the time the reading is done, as the app
 * would have it.
 */
async function* streamed(read, samples) {
  const model = catalog.models.find((m) => m.id === (option("--model") ?? "omni-300m"));
  const every = Number(option("--every")) || EARLY;
  const pace = Number(option("--pace")) || model?.m4.perSecond || 0.25;
  const cost = (seconds) => seconds * pace;
  const early = new EarlyReading();
  const done = [];
  const cutter = new Pieces((p) => done.push(p));
  let lastEarly = 0;
  // the reader is busy until then (a reading takes its time; the next waits)
  let free = 0;
  for (let i = 0; i < samples.length; i += RATE / 10) {
    cutter.push(samples.subarray(i, i + RATE / 10));
    const now = (i + RATE / 10) / RATE;
    if (now < free) continue;
    const piece = done.shift();
    if (piece) {
      const { text } = await read(piece.sound);
      early.ended(piece.start);
      free = now + cost(piece.sound.length / RATE);
      yield { start: piece.start, text, final: true, when: free };
      continue;
    }
    const current = cutter.current();
    if (!current || now - lastEarly < every) continue;
    const from = early.from(current, pace, every * 0.6 * 0.9);
    const window = current.sound.subarray(Math.floor(from * RATE));
    if (cost(window.length / RATE) >= every * 0.6) continue;
    lastEarly = now;
    const { text, words } = await read(window);
    free = now + cost(window.length / RATE);
    const taken = words && early.take(current, from, words);
    yield {
      start: current.start,
      text: taken ? (args.includes("--sure") ? taken.sure : taken.settled) : text,
      shown: taken?.shown ?? text,
      final: false,
      when: free,
    };
  }
  cutter.flush();
  for (const piece of done)
    yield {
      start: piece.start,
      text: (await read(piece.sound)).text,
      final: true,
      when: samples.length / RATE,
    };
  console.log(
    `\n${clock(samples.length / RATE)} of sound, heard as it was spoken, read at ${pace} s per second of sound`,
  );
}

/** A streaming model (transducer.ts), as the app runs it: 0.1 s at a time; while a sentence goes on, its last word held back. Always as heard (--stream or not). */
async function* transduced(model, samples) {
  const dir = await listenFiles(model.id);
  const session = (name) =>
    ort.InferenceSession.create(join(dir, name), { intraOpNumThreads: threads });
  const [encoder, decoder, joiner] = await Promise.all(
    ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"].map(session),
  );
  const t = new Transducer(ort, encoder, decoder, joiner, {
    ...model.stream,
    tokens: readTokens(readFileSync(join(dir, "tokens.txt"), "utf8")),
  });
  let busy = 0;
  for (let i = 0; i < samples.length; i += RATE / 10) {
    const start = performance.now();
    const out = await t.push(samples.subarray(i, i + RATE / 10));
    busy += performance.now() - start;
    const when = (i + RATE / 10) / RATE;
    for (const h of out)
      yield {
        start: h.start,
        text: h.final ? h.text : heldBack(h.text),
        shown: h.text,
        final: h.final,
        when,
      };
  }
  const seconds = samples.length / RATE;
  console.log(
    `\n${clock(seconds)} of sound, streamed; the model took ${(busy / 1000).toFixed(0)} s (${((busy / 1000 / seconds) * 100).toFixed(1)}% of the time, ${threads} threads)`,
  );
}

// --follow "<passage>": the passage on the screen, followed as it's read (core's Following): when the slide moves to each verse;
// --follow-key <json>: { "starts": [seconds each verse begins] }, how late each move is; --no-ahead: not on to the next verse as one ends
const followed = option("--follow") && bible && parsePassage(option("--follow"), books);
const following =
  followed && new Following(passageVerses(followed, bible.bookVerses).map((v) => [v.text]));
if (following) following.ahead = !args.includes("--no-ahead");
const moves = [];

// --autopilot: the screen as autopilot keeps it (useAutopilot.ts): a verse suggested waits, then goes up (decide); the passage up
// is followed as it's read, on past its end into the chapter's next verses (the passage up again, to the verse read)
const pilot = args.includes("--autopilot") &&
  bible && {
    o: { ...AUTOPILOT, on: true, quotes: args.includes("--quotes") },
    screen: undefined,
    pending: undefined,
    log: [],
  };
const show = (passage, index, t, why) => {
  const verses = passageVerses(passage, bible.bookVerses);
  const after = versesAfter(passage, bible.bookVerses);
  const following =
    verses.length > 1 || after.length
      ? new Following(
          [...verses, ...after].map((v) => [v.text]),
          index,
          t,
          verses.length,
        )
      : undefined;
  if (following) following.ahead = !args.includes("--no-ahead");
  pilot.screen = {
    passage,
    verses,
    after,
    index,
    following,
    since: t,
    ref: passageRef(passage, books),
  };
  hearing.reading({ book: passage.book, chapter: passage.from.chapter }, t);
  const v = verses[index];
  pilot.log.push({
    at: t,
    ref: `${pilot.screen.ref}${verses.length > 1 ? ` [${v.chapter}:${v.verse}]` : ""}`,
    why,
  });
  console.log(
    `  ▣ ${pilot.log.at(-1).ref} on the screen at ${clock(t)}.${Math.floor((t % 1) * 10)} (${why})`,
  );
};
const tick = (t) => {
  const p = pilot.pending;
  if (!p || t < p.due) return;
  const sc = pilot.screen;
  const screen = sc
    ? { kind: "verse", passage: sc.ref, since: sc.since * 1000, ours: true }
    : { kind: "nothing", since: 0 };
  const d = decide(passageRef(p.s.passage, books), p.due * 1000, t * 1000, screen, pilot.o);
  if (d.do === "wait") return;
  pilot.pending = undefined;
  if (d.do === "show") show(p.s.passage, 0, t, `${p.s.kind} "${p.s.words}"`);
};
const save = option("--save");
if (save) writeFileSync(save, "");

const suggestions = [];
for await (const event of heard()) {
  const { start, text, shown = text, final = true, when } = event;
  if (save) appendFileSync(save, `${JSON.stringify(event)}\n`);
  if (pilot) {
    const t = when ?? start;
    tick(t);
    const sc = pilot.screen;
    const moved = sc?.following?.hear(shown, t);
    if (sc && moved !== undefined && moved !== sc.index) {
      if (moved >= sc.verses.length) {
        const v = sc.after[moved - sc.verses.length];
        show({ ...sc.passage, to: { chapter: v.chapter, verse: v.verse } }, moved, t, "read on");
      } else {
        sc.index = moved;
        const v = sc.verses[moved];
        pilot.log.push({ at: t, ref: `${sc.ref} [${v.chapter}:${v.verse}]`, why: "followed" });
        console.log(
          `  ▣ ${pilot.log.at(-1).ref} on the screen at ${clock(t)}.${Math.floor((t % 1) * 10)} (followed)`,
        );
      }
    }
  }
  const moved = following?.hear(shown, when ?? start);
  if (moved !== undefined) {
    moves.push({ verse: moved, at: when ?? start });
    console.log(
      `  ⇒ verse ${followed.from.verse + moved} on the screen at ${clock(when ?? start)}.${Math.floor(((when ?? start) % 1) * 10)}`,
    );
  }
  if (final) console.log(`[${clock(start)}] ${text}`);
  // --early: what each early reading settled on, and when
  else if (args.includes("--early"))
    console.log(`  ~ ${clock(when)}.${Math.floor((when % 1) * 10)} ${text}`);
  for (const s of hearing.add(text, start, final)) {
    console.log(
      `  → ${refOf(s.passage)}  (${s.kind}: "${s.words}")${when !== undefined ? `  at ${clock(when)}.${Math.floor((when % 1) * 10)}${final ? "" : ", early"}` : ""}`,
    );
    suggestions.push({ ...s, at: when ?? start });
    if (pilot && worthShowing(s, pilot.o)) {
      const t = when ?? start;
      const sc = pilot.screen;
      const inside = sc ? inPassage(s, sc) : { do: "outside" };
      if (inside.do === "go") {
        sc.index = inside.index;
        sc.following?.goTo(inside.index, t);
        const v = sc.verses[inside.index];
        pilot.log.push({
          at: t,
          ref: `${sc.ref} [${v.chapter}:${v.verse}]`,
          why: `${s.kind} "${s.words}"`,
        });
        console.log(
          `  ▣ ${pilot.log.at(-1).ref} on the screen at ${clock(t)}.${Math.floor((t % 1) * 10)} (${s.kind})`,
        );
      } else if (inside.do === "outside") pilot.pending = { s, due: t + pilot.o.wait };
    }
  }
}
console.log(`${suggestions.length} suggestions`);
if (option("--follow-key")) {
  const { starts } = JSON.parse(readFileSync(option("--follow-key"), "utf8"));
  console.log(`\nfollowing ${option("--follow")}:`);
  starts.forEach((at, i) => {
    if (i === 0) return;
    const m = moves.find((x) => x.verse === i);
    const late = m && m.at - at;
    console.log(
      `  verse ${followed.from.verse + i}, begun ${clock(at)}: ${m ? `on the screen ${Math.abs(late).toFixed(1)} s ${late < 0 ? "before" : "after"}` : "never"}`,
    );
  });
  const wrong = moves.filter((m, k) => m.verse !== (moves[k - 1]?.verse ?? 0) + 1);
  console.log(`  moves out of order: ${wrong.length}`);
}

// against the answer key: a reference counts as found if a suggestion of it (or overlapping it) came from 45 s before to 90 s after
if (option("--key")) {
  const key = JSON.parse(readFileSync(option("--key"), "utf8"));
  const span = (p) => [p.from.chapter * 1000 + p.from.verse, p.to.chapter * 1000 + p.to.verse];
  const overlaps = (a, b) =>
    a.book === b.book && span(a)[0] <= span(b)[1] && span(b)[0] <= span(a)[1];
  const events = key.events
    .map((e) => ({ ...e, passage: parsePassage(e.ref, books) }))
    .filter((e) => e.passage && e.kind !== "book");
  const near = (s, e) => overlaps(s.passage, e.passage) && s.at >= e.at - 45 && s.at <= e.end + 90;
  const missed = events.filter((e) => e.show && !suggestions.some((s) => near(s, e)));
  const wrong = suggestions.filter((s) => !events.some((e) => near(s, e)));
  const shown = events.filter((e) => e.show);
  const others = events.filter((e) => !e.show);
  console.log(`\nagainst ${option("--key")} (${key.model}):`);
  console.log(`  to show: ${shown.length - missed.length} of ${shown.length} found`);
  for (const e of missed)
    console.log(`    missed ${clock(e.at)} ${e.ref} (${e.kind}: "${e.said}")`);
  console.log(
    `  in passing (quoted, alluded to): ${others.filter((e) => suggestions.some((s) => near(s, e))).length} of ${others.length} found`,
  );
  console.log(`  suggestions the key hasn't: ${wrong.length}`);
  for (const s of wrong)
    console.log(`    ${clock(s.at)} ${refOf(s.passage)} (${s.kind}: "${s.words}")`);
  if (stream) {
    // how soon: from when the speaker began on it (the key's time) to the suggestion, and the output after autopilot's wait
    const wait = Number(option("--wait") ?? 2);
    const delays = [];
    let inTime = 0;
    console.log(`\n  how soon (autopilot showing it ${wait} s after it's suggested):`);
    // what autopilot shows: verses said, quotes when asked; never a chapter
    const shows = (x) =>
      x.kind === "reference" ||
      x.kind === "verse" ||
      (x.kind === "quote" && args.includes("--quotes"));
    for (const e of shown) {
      const s = suggestions.filter((x) => shows(x) && near(x, e)).sort((a, b) => a.at - b.at)[0];
      if (!s) continue;
      const delay = s.at - e.at;
      const left = e.end - (s.at + wait);
      delays.push(delay);
      if (left >= 0) inTime++;
      console.log(
        `    ${clock(e.at)} ${e.ref.padEnd(20)} ${delay.toFixed(1).padStart(5)} s after it began; ${left >= 0 ? `up ${left.toFixed(0)} s before` : `up ${(-left).toFixed(0)} s after`} the speaker was done with it (${e.kind})`,
      );
    }
    delays.sort((a, b) => a - b);
    console.log(
      `  median ${delays[Math.floor(delays.length / 2)]?.toFixed(1)} s after it began; on the output in time for ${inTime} of ${delays.length} (of ${shown.length} to show)`,
    );
  }
}
