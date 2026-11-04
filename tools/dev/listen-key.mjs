// An answer key for listening for verses: every Bible reference a recorded
// sermon makes, when, and how (said in full, in part, read without its
// reference, quoted in passing, alluded to), as Gemini hears the recording.
// tools/dev/listen.mjs --key scores the app's suggestions against it. With
// --transcript, Gemini only writes down what's said, word for word, with no
// references picked out: a transcript tools/dev/listen.mjs --replay hears (what
// the app makes of words heard right), and one to find the references in by
// reading it. Gemini
// listens through the Antigravity CLI (agy), part by part (10.5 minutes, each
// told where the last one left off), so the recording goes to Google: only
// for sermons that may be shared. The keys stay out of git, like the sermons.
//
// usage: node tools/dev/listen-key.mjs <recording> [--transcript] [--out <file>] [--model gemini-3.8-flash-high] [--agy <path>]
//   any sound file macOS's afconvert reads; writes <recording>.key.json unless
//   --out says otherwise: { recording, model, events: [{ at, end, ref, kind, said, show, note }] },
//   times in seconds. With --transcript, <recording>.transcript.txt: "[12:34] words" a sentence,
//   three parts at a time, each saved as it comes (<out>.part<n>.json, kept if a run stops short, and
//   used, not asked again, by the next; removed once the transcript is written).
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { RATE } from "../../packages/listen/src/speech.ts";
import { sound, wav } from "./sound.mjs";

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const recording = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!recording) {
  console.error(
    "usage: node tools/dev/listen-key.mjs <recording> [--transcript] [--out <file>] [--model gemini-3.8-flash-high] [--agy <path>]",
  );
  process.exit(2);
}
const model = option("--model") ?? "gemini-3.8-flash-high";
const agy = option("--agy") ?? join(homedir(), ".local/bin/agy");
const transcript = args.includes("--transcript");
const out = option("--out") ?? `${recording}.${transcript ? "transcript.txt" : "key.json"}`;
const PART = 600;
const OVERLAP = 30;

const KINDS = {
  full: 'book, chapter and verse said ("turn to John 3:16")',
  partial:
    'only part said ("look at verse 18", "the next verse", "chapter 4"), the rest from context',
  read: "the verse read aloud without its reference said at that point",
  quoted: "a phrase of it quoted or paraphrased in passing",
  allusion: "its story or idea referred to without its words",
  book: "a book or chapter named with no verse",
};
const schema = {
  type: "object",
  properties: {
    events: {
      type: "array",
      items: {
        type: "object",
        properties: {
          start: {
            type: "string",
            description: "mm:ss in this audio file when the passage is first identifiable",
          },
          end: {
            type: "string",
            description: "mm:ss when the speaker stops reading or referring to it",
          },
          ref: {
            type: "string",
            description:
              "the passage as Book Chapter:Verse or Book Chapter:Verse-Verse (KJV numbering), resolved from context; empty if it can't be identified",
          },
          kind: {
            type: "string",
            enum: Object.keys(KINDS),
            description: Object.entries(KINDS)
              .map(([k, v]) => `${k}: ${v}`)
              .join("; "),
          },
          said: {
            type: "string",
            description:
              "the speaker's exact words that point to it (the reference words, or the first words read)",
          },
          show: {
            type: "boolean",
            description: "would a church projection operator put this verse on screen",
          },
          note: {
            type: "string",
            description: "how the reference was resolved, if not from the words alone",
          },
        },
        required: ["start", "end", "ref", "kind", "said", "show", "note"],
      },
    },
    context_at_end: {
      type: "string",
      description:
        'the book and chapter the speaker is in at the end of this file, and anything a later part needs to resolve "the same chapter" or "verse 12"',
    },
  },
  required: ["events", "context_at_end"],
};
const transcriptSchema = {
  type: "object",
  properties: {
    sentences: {
      type: "array",
      items: {
        type: "object",
        properties: {
          start: {
            type: "string",
            description: "mm:ss in this audio file when the sentence starts",
          },
          text: { type: "string", description: "exactly the words said" },
        },
        required: ["start", "text"],
      },
    },
  },
  required: ["sentences"],
};

const seconds = (t) => t.split(":").reduce((s, n) => s * 60 + Number(n), 0);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const samples = sound(recording);
const parts = Math.ceil(samples.length / RATE / PART);
// its real path: the permission rule must name the folder as Gemini sees it (/var is /private/var on a Mac)
const dir = realpathSync(mkdtempSync(join(tmpdir(), "presenter-key-")));

/** Gemini's answer about one part, in `work`: it may read the files there, nothing else (no commands, no edits). Asked twice if it fails. */
async function ask(work, prompt) {
  const settings = JSON.stringify({
    permissions: { allow: [`read_file(${work}/**)`, `view_file(${work}/**)`] },
  });
  for (let tries = 1; ; tries++)
    try {
      const { stdout } = await promisify(execFile)(
        agy,
        [
          "-p",
          prompt,
          "--model",
          model,
          "--mode",
          "plan",
          "--settings",
          settings,
          "--json-schema",
          join(dir, "schema.json"),
          "--output-format",
          "json",
          "--print-timeout",
          "900s",
        ],
        {
          cwd: work,
          encoding: "utf8",
          maxBuffer: 64 << 20,
        },
      );
      const reply = JSON.parse(stdout);
      // the answer, after whatever the agent says first
      const text = reply.response ?? "";
      return JSON.parse(text.slice(text.indexOf('{"'), text.lastIndexOf("}") + 1));
    } catch (e) {
      if (tries === 2) throw e;
      console.error(`asked again: ${e.message.split("\n")[0]}`);
    }
}

const about = (i) =>
  `It is part ${i + 1} of ${parts} of a recorded sermon (each part is ${(PART + OVERLAP) / 60} minutes, starting ${(i * PART) / 60} minutes in; parts overlap by ${OVERLAP} s).`;
const open =
  "Open the audio file part.m4a in this folder with your file viewing tool (do not run any terminal commands, do not edit files) and listen to all of it.";
const events = [];
const lines = [];
let context = "This is the start of the sermon.";
try {
  writeFileSync(join(dir, "schema.json"), JSON.stringify(transcript ? transcriptSchema : schema));
  // each part as its own file, in its own folder (Gemini may read that folder alone)
  const works = [];
  for (let i = 0; i < parts; i++) {
    const work = join(dir, `part${i}`);
    mkdirSync(work);
    writeFileSync(
      join(dir, `part${i}.wav`),
      wav(samples.subarray(i * PART * RATE, ((i + 1) * PART + OVERLAP) * RATE)),
    );
    execFileSync("afconvert", [
      "-f",
      "m4af",
      "-d",
      "aac",
      "-b",
      "48000",
      join(dir, `part${i}.wav`),
      join(work, "part.m4a"),
    ]);
    works.push(work);
  }
  // the overlap is the next part's
  const mine = (i, start) => i === parts - 1 || seconds(start) < PART;
  if (transcript) {
    // a transcript needs no context from the parts before: three parts at once
    const answers = [];
    let next = 0;
    const prompt = (i) => `${open} ${about(i)}

Transcribe it verbatim: every word as said, in order, sentence by sentence, with the time each sentence starts. Don't correct, tidy, summarize or explain anything, and don't identify Bible references or quotations: write numbers as the words said ("chapter three verse sixteen", "three sixteen"), never as digits or references, and book names as said. Keep repetitions, false starts and filler words. Answer with JSON matching the schema.`;
    await Promise.all(
      Array.from({ length: Math.min(3, parts) }, async () => {
        while (next < parts) {
          const i = next++;
          // a part already answered (a run stopped or failed before the end) is kept, not asked again
          const saved = `${out}.part${i}.json`;
          if (existsSync(saved)) answers[i] = JSON.parse(readFileSync(saved, "utf8"));
          else {
            answers[i] = await ask(works[i], prompt(i));
            writeFileSync(saved, JSON.stringify(answers[i]));
          }
          console.error(`part ${i + 1} of ${parts}: ${answers[i].sentences.length} sentences`);
        }
      }),
    );
    answers.forEach((answer, i) => {
      for (const { start, text } of answer.sentences)
        if (mine(i, start)) lines.push({ at: i * PART + seconds(start), text: text.trim() });
    });
  } else
    for (let i = 0; i < parts; i++) {
      const answer = await ask(
        works[i],
        `${open} ${about(i)} Context from the earlier parts: ${context}

List every reference to a Bible passage the speaker makes, in order: references said in full ("John 3:16"), partial ones ("look at verse 18", "in the same chapter", "the next verse") resolved from context, verses read aloud without a reference said, verses quoted or paraphrased in passing, allusions to a passage's story, and books or chapters named. Be exhaustive and exact about the timestamps; this is ground truth for testing software that suggests verses to a projection operator as a preacher speaks. Use KJV numbering. Answer with JSON matching the schema.`,
      );
      for (const { start, end, ...e } of answer.events)
        if (mine(i, start))
          events.push({ at: i * PART + seconds(start), end: i * PART + seconds(end), ...e });
      context = answer.context_at_end || context;
      console.error(`part ${i + 1} of ${parts}: ${answer.events.length} references`);
    }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (transcript) {
  lines.sort((a, b) => a.at - b.at);
  writeFileSync(out, `${lines.map((l) => `[${clock(l.at)}] ${l.text}`).join("\n")}\n`);
  for (let i = 0; i < parts; i++) rmSync(`${out}.part${i}.json`, { force: true });
  console.log(`${lines.length} sentences in ${out}`);
} else {
  events.sort((a, b) => a.at - b.at);
  writeFileSync(
    out,
    `${JSON.stringify({ recording: basename(recording), model, events }, null, 2)}\n`,
  );
  console.log(
    `${events.length} references (${events.filter((e) => e.show).length} to show) in ${out}`,
  );
}
