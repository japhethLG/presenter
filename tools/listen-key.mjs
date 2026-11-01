// An answer key for listening for verses: every Bible reference a recorded
// sermon makes, when, and how (said in full, in part, read without its
// reference, quoted in passing, alluded to), as Gemini hears the recording.
// tools/listen.mjs --key scores the app's suggestions against it. Gemini
// listens through the Antigravity CLI (agy), part by part (10.5 minutes, each
// told where the last one left off), so the recording goes to Google: only
// for sermons that may be shared. The keys stay out of git, like the sermons.
//
// usage: node tools/listen-key.mjs <recording> [--out <key.json>] [--model gemini-3.8-flash-high] [--agy <path>]
//   any sound file macOS's afconvert reads; writes <recording>.key.json unless
//   --out says otherwise: { recording, model, events: [{ at, end, ref, kind, said, show, note }] },
//   times in seconds.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { RATE } from "../apps/web/src/listen/speech.ts";
import { sound, wav } from "./sound.mjs";

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const recording = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!recording) {
  console.error("usage: node tools/listen-key.mjs <recording> [--out <key.json>] [--model gemini-3.8-flash-high] [--agy <path>]");
  process.exit(2);
}
const model = option("--model") ?? "gemini-3.8-flash-high";
const agy = option("--agy") ?? join(homedir(), ".local/bin/agy");
const out = option("--out") ?? `${recording}.key.json`;
const PART = 600;
const OVERLAP = 30;

const KINDS = {
  full: 'book, chapter and verse said ("turn to John 3:16")',
  partial: 'only part said ("look at verse 18", "the next verse", "chapter 4"), the rest from context',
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
          start: { type: "string", description: "mm:ss in this audio file when the passage is first identifiable" },
          end: { type: "string", description: "mm:ss when the speaker stops reading or referring to it" },
          ref: { type: "string", description: "the passage as Book Chapter:Verse or Book Chapter:Verse-Verse (KJV numbering), resolved from context; empty if it can't be identified" },
          kind: {
            type: "string",
            enum: Object.keys(KINDS),
            description: Object.entries(KINDS)
              .map(([k, v]) => `${k}: ${v}`)
              .join("; "),
          },
          said: { type: "string", description: "the speaker's exact words that point to it (the reference words, or the first words read)" },
          show: { type: "boolean", description: "would a church projection operator put this verse on screen" },
          note: { type: "string", description: "how the reference was resolved, if not from the words alone" },
        },
        required: ["start", "end", "ref", "kind", "said", "show", "note"],
      },
    },
    context_at_end: { type: "string", description: 'the book and chapter the speaker is in at the end of this file, and anything a later part needs to resolve "the same chapter" or "verse 12"' },
  },
  required: ["events", "context_at_end"],
};

const seconds = (t) => t.split(":").reduce((s, n) => s * 60 + Number(n), 0);
const samples = sound(recording);
const parts = Math.ceil(samples.length / RATE / PART);
const dir = mkdtempSync(join(tmpdir(), "presenter-key-"));
const events = [];
let context = "This is the start of the sermon.";
try {
  writeFileSync(join(dir, "schema.json"), JSON.stringify(schema));
  for (let i = 0; i < parts; i++) {
    const work = join(dir, `part${i}`);
    mkdirSync(work);
    writeFileSync(join(dir, "part.wav"), wav(samples.subarray(i * PART * RATE, ((i + 1) * PART + OVERLAP) * RATE)));
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "48000", join(dir, "part.wav"), join(work, "part.m4a")]);
    const prompt = `Open the audio file part.m4a in this folder with your file viewing tool (do not run any terminal commands, do not edit files) and listen to all of it. It is part ${i + 1} of ${parts} of a recorded sermon (each part is ${(PART + OVERLAP) / 60} minutes, starting ${(i * PART) / 60} minutes in; parts overlap by ${OVERLAP} s). Context from the earlier parts: ${context}

List every reference to a Bible passage the speaker makes, in order: references said in full ("John 3:16"), partial ones ("look at verse 18", "in the same chapter", "the next verse") resolved from context, verses read aloud without a reference said, verses quoted or paraphrased in passing, allusions to a passage's story, and books or chapters named. Be exhaustive and exact about the timestamps; this is ground truth for testing software that suggests verses to a projection operator as a preacher speaks. Use KJV numbering. Answer with JSON matching the schema.`;
    const reply = JSON.parse(
      execFileSync(agy, ["-p", prompt, "--model", model, "--mode", "plan", "--json-schema", join(dir, "schema.json"), "--output-format", "json", "--print-timeout", "900s"], {
        cwd: work,
        encoding: "utf8",
        maxBuffer: 64 << 20,
      }),
    );
    // the answer, after whatever the agent says first
    const text = reply.response ?? "";
    const answer = JSON.parse(text.slice(text.indexOf('{"'), text.lastIndexOf("}") + 1));
    for (const { start, end, ...e } of answer.events) {
      // the overlap is the next part's
      if (i < parts - 1 && seconds(start) >= PART) continue;
      events.push({ at: i * PART + seconds(start), end: i * PART + seconds(end), ...e });
    }
    context = answer.context_at_end || context;
    console.error(`part ${i + 1} of ${parts}: ${answer.events.length} references`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
events.sort((a, b) => a.at - b.at);
writeFileSync(out, `${JSON.stringify({ recording: basename(recording), model, events }, null, 2)}\n`);
console.log(`${events.length} references (${events.filter((e) => e.show).length} to show) in ${out}`);
