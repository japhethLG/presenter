// Slides, Bible passages and songs for a document (`/api/ai/slides`). The document comes as
// numbered blocks (core/document.ts documentBlocks) and Claude answers with block numbers only;
// checkedPlan drops any number the document doesn't have, so the slides only ever hold the
// document's own words.

/** Songs from the church's library that fit a sermon, by id. */
const SONGS_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["id", "when", "reason"],
    properties: {
      id: { type: "string" },
      when: { type: "string", enum: ["opening", "before the sermon", "response", "closing"] },
      reason: { type: "string" },
    },
  },
};

const block = { type: "integer" };
const SLIDE_KINDS = ["title", "section", "point", "text", "quote", "closing"];
const LEFT_OUT = ["cue", "note", "repeat"];
const HOW = ["cited", "named", "quoted"];

/** What Claude answers for a document: its outline as slides, by block numbers, never words of its own. */
export const SLIDES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "kind", "structure", "note", "slides", "left", "passages", "songs"],
  properties: {
    title: { type: "string" },
    kind: { type: "string", enum: ["sermon", "other"] },
    structure: { type: "string", enum: ["document", "proposed"] },
    note: { type: "string" },
    slides: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "heading", "section", "from", "to"],
        properties: {
          kind: { type: "string", enum: SLIDE_KINDS },
          heading: { anyOf: [block, { type: "null" }] },
          section: { anyOf: [block, { type: "null" }] },
          from: block,
          to: block,
        },
      },
    },
    left: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from", "to", "why"],
        properties: { from: block, to: block, why: { type: "string", enum: LEFT_OUT } },
      },
    },
    passages: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ref", "at", "how"],
        properties: {
          ref: { type: "string" },
          at: block,
          how: { type: "string", enum: HOW },
        },
      },
    },
    songs: SONGS_SCHEMA,
  },
};

export const SLIDES_SYSTEM = `You make the slides for a church's screen from a document: usually a sermon or sermon notes, sometimes something else (an announcement, a report, a budget proposal). The slides are the document as its author wrote it, in its order and its structure, divided into slides. The words on them are the document's own.

The document comes as numbered blocks, one per line: "[12] text". A heading is one block, marked (heading); every other line is split into its sentences, one block each, marked (bold) when the line is in bold. Each item of a list written in one paragraph ("(1) … (2) …") starts a block of its own.

You never write slide text. You only choose blocks by their numbers; the app copies their exact words onto the slides. Don't interpret, summarise, shorten or translate.

Follow the document's outline exactly:
- Every heading, numbered or lettered point and sub-point becomes a slide, in the document's order: its title; each section (a main point such as "I." or "II.", an introduction, a conclusion); each point under a section ("A.", "B."), with its items ("(1)", "(2)", "(a)") as the slide's text, in their order.
- Every sentence of the document goes on a slide. Never leave one out because it seems less important, long or repetitive: a long point keeps all of it, and the app spreads a slide's text over as many screens as it needs. The only blocks left out are:
  - "cue": a line that only leads into what comes next, for the speaker ("Transition: Read Joshua 9:3-16.", "The second guideline is"), or a heading's own label line such as "Introduction:" when the next slide already shows it;
  - "note": a note to the speaker, not for the congregation ("[Comment on each point.]", "Pause here");
  - "repeat": the same words again, as they already are on a slide.
  List each in left, with its reason. Anything else left out is a mistake.

Give:
- title: a short name for the presentation, in the document's language. It names it in the library; it isn't shown on a slide.
- kind: "sermon" for a sermon or sermon notes, else "other".
- structure: "document" when the document marks its outline itself: headings, lines in bold, or labels such as "I.", "A.", "1." or "Introduction:" on the lines that are its points. "proposed" when it doesn't (a manuscript in plain paragraphs) and you chose which sentences are its points, even when its words say "the first guideline is". Then each point's heading is the sentence of the document that states it most plainly, still by number, and its sentences follow it in order.
- note: one or two plain sentences to the person preparing the service, in English, not shown on a slide: for "document", which outline you followed ("Title, introduction, four guidelines with their points, conclusion"); for "proposed", what you proposed and why.
- slides, in the document's order, no block on two slides:
  - kind: "title" for the opening slide with the document's title or theme (and its Bible passage when it gives one); "section" for a main point, introduction or conclusion heading; "point" for a point under a section, with its items; "text" for text with no heading of its own (an illustration, an explanation); "quote" for a quotation or a passage of Scripture the author quotes at length on its own; "closing" for the closing appeal or prayer.
  - heading: the number of the block that states the slide's point: the document's own heading or label for it. null when the slide needs none.
  - section: for a point, or text, under a section: the number of that section's heading block, so the slide shows where it belongs. null otherwise.
  - from, to: the first and last blocks of the slide's text, both included, in order. Start after the heading when it comes first. A slide that is its heading alone has from and to equal to the heading. A slide may run over blocks you leave out (a note in the middle of a point): they aren't shown, and the point stays one slide.
- left: what is on no slide, as from and to block numbers, and why ("cue", "note" or "repeat").
- passages: the Bible passages the document reads or relies on, in the order they come up, as references with English book names, such as "John 3:16-18" or "Psalm 23". For each, at: the block where it comes up, and how:
  - "cited": that block gives the reference ("Juan 3:16", "Rom. 8:28", "(Proverbs 18:13)", "(v.7)" read with the sermon's passage);
  - "named": it names the book and chapter or verse in words ("in the eighth chapter of Romans", "Paul tells the Corinthians");
  - "quoted": it quotes a verse, or plainly echoes one, without saying where it is from. Only when you are sure which verse it is.
  Give none for a document that doesn't use the Bible.
- songs: only for a sermon: up to 5 songs from the church's library that fit it, each with when it fits (opening, before the sermon, response, closing) and a short reason. Only ids from the library list. If none fit, or it isn't a sermon, give none.

The person preparing the service may ask for changes to your previous answer. Then make them, keep the rest as it was, and keep to everything above: the words stay the document's own, chosen by number, in the document's order. If they ask for words of your own (a new title on a slide, a summary), say in the note that the slides can only hold the document's words, and do what you can with them.

The document may be in English, Cebuano, Tagalog or a mix of them.`;

/** A document's block: one heading, or one sentence (bold when its line is). */
export interface DocumentBlock {
  id: number;
  text: string;
  kind: "heading" | "bold" | "text";
}

/** A song of the church's library, as Claude is shown it. */
export interface LibrarySong {
  id: string;
  title: string;
  tags: string;
  first: string;
}

export interface PlanSlide {
  kind: string;
  heading: number | null;
  section: number | null;
  from: number;
  to: number;
}

/** A checked answer: only block numbers the document has, and the blocks it put nowhere. */
export interface Plan {
  title: string;
  kind: "sermon" | "other";
  structure: "document" | "proposed";
  note: string;
  slides: PlanSlide[];
  left: { from: number; to: number; why: string }[];
  /** Blocks on no slide and not left out, for the operator to see. */
  unplaced: number[];
  passages: { ref: string; at: number; how: string }[];
  songs: { id: string; when: string; reason: string }[];
}

/** The request to Claude for a document's slides; with a previous answer and the feedback on it, for a revision. */
export function slidesPrompt({
  blocks,
  songs,
  previous,
  feedback,
}: {
  blocks: DocumentBlock[];
  songs: LibrarySong[];
  previous?: Omit<Plan, "unplaced">;
  feedback?: string;
}): string {
  const doc = blocks
    .map((b) => `[${b.id}]${b.kind === "text" ? "" : ` (${b.kind})`} ${b.text}`)
    .join("\n");
  const library = songs.map((s) => `${s.id} | ${s.title} | ${s.tags} | ${s.first}`).join("\n");
  const revision = previous
    ? `\n\n<previous_answer>\n${JSON.stringify(previous)}\n</previous_answer>\n\n<feedback>\n${feedback}\n</feedback>\n\nRevise the previous answer as the feedback asks.`
    : "";
  return `<document>\n${doc}\n</document>\n\nThe church's songs (id | title | tags | first line):\n${library || "(none)"}${revision}`;
}

// What Claude answered, before it is checked: anything at all.
// biome-ignore lint/suspicious/noExplicitAny: an unchecked answer, read field by field below
type Unchecked = any;

/**
 * An answer for a document of `last` blocks, kept to what it may hold: block numbers it has,
 * slides in order with no block on two, and the blocks on no slide and not left out. Also checks
 * a previous answer sent back for a revision.
 */
export function checkedPlan(output: Unchecked, last: number, library: { id: string }[] = []): Plan {
  const isBlock = (n: unknown): n is number =>
    Number.isInteger(n) && (n as number) >= 1 && (n as number) <= last;
  const text = (v: unknown, max: number) =>
    String(v ?? "")
      .trim()
      .slice(0, max);
  const range = (from: number, to: number) => [...Array(to - from + 1)].map((_, i) => from + i);
  const known = new Set(library.map((s) => s.id));
  const sermon = output?.kind === "sermon";
  const taken = new Set<number>();
  const slides: PlanSlide[] = [];
  const offered = [...(output?.slides ?? [])]
    .filter((s) => isBlock(s?.from) && isBlock(s?.to) && s.from <= s.to)
    .sort((a, b) => a.from - b.from)
    .slice(0, 300);
  for (const s of offered) {
    const heading = isBlock(s.heading) ? s.heading : null;
    const blocks = range(s.from, s.to).concat(heading ?? []);
    // A block already on a slide isn't put on another (one left out inside a slide's range isn't on it).
    if (blocks.some((b) => taken.has(b) && b !== heading)) continue;
    for (const b of blocks) taken.add(b);
    slides.push({
      kind: SLIDE_KINDS.includes(s.kind) ? s.kind : "text",
      heading,
      section: isBlock(s.section) ? s.section : null,
      from: s.from,
      to: s.to,
    });
  }
  const left = (output?.left ?? [])
    .filter((l: Unchecked) => isBlock(l?.from) && isBlock(l?.to) && l.from <= l.to)
    .slice(0, 500)
    .map((l: Unchecked) => ({
      from: l.from,
      to: l.to,
      why: LEFT_OUT.includes(l.why) ? l.why : "cue",
    }));
  const placed = new Set([
    ...taken,
    ...left.flatMap((l: { from: number; to: number }) => range(l.from, l.to)),
  ]);
  return {
    title: text(output?.title, 120),
    kind: sermon ? "sermon" : "other",
    structure: output?.structure === "proposed" ? "proposed" : "document",
    note: text(output?.note, 600),
    slides,
    left,
    unplaced: range(1, last).filter((n) => !placed.has(n)),
    passages: (output?.passages ?? [])
      .filter((p: Unchecked) => isBlock(p?.at) && text(p?.ref, 60))
      .slice(0, 60)
      .map((p: Unchecked) => ({
        ref: text(p.ref, 60),
        at: p.at,
        how: HOW.includes(p.how) ? p.how : "cited",
      })),
    songs: sermon
      ? (output?.songs ?? [])
          .filter((s: Unchecked) => known.has(s?.id))
          .slice(0, 8)
          .map((s: Unchecked) => ({
            id: s.id,
            when: text(s.when, 30),
            reason: text(s.reason, 240),
          }))
      : [],
  };
}
