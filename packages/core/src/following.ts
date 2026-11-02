// Following the reading (listening for verses, docs/roadmap.md 9): a passage
// of several verses is on the screen, and the preacher reads it. Which verse
// is being read now, from the words heard as they come, so the slide moves to
// each verse as it begins, not seconds later when its words are found among
// the whole Bible's (quoted.ts).
//
// Matched only against the passage's own verses (in each Bible the library
// has: the screen may show one, the preacher read another), and only forward,
// within the rest of the verse being read and the next one: a run of words
// heard that is found there, and only once there ("unto us", "Jesus Christ"
// come back verse after verse), moves it on. Words a letter off count (a
// model's "Buy or given unto us" for "Whereby are given unto us").

/** Words as they are compared: lower case, letters and digits only. */
export const followWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** At most one letter added, left out or changed. */
function nearly(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return a.length - i - j <= 1 && b.length - i - j <= 1;
}

/** Words heard in a row that must match: three, or two long ones ("according as"); short words alone ("and of the") say nothing. */
const RUNS = [
  { words: 3, letters: 9 },
  { words: 2, letters: 10 },
];
/** Seconds: nothing of the passage heard this long, it isn't being read (the sermon went on): following waits for it again. */
export const READING_GAP = 20;

export class Following {
  /** Each verse's words, in each of its texts. */
  private readonly texts: string[][][];
  /** The verse being read. */
  private verse: number;
  /** When words of the verse being read, or the next, were last heard (seconds). */
  private lastHeard = -Infinity;

  /** `verses`: each verse's text, in one or more Bibles; `from`: the verse on the screen; `now`: when it went up (seconds). */
  constructor(verses: string[][], from = 0, now?: number) {
    this.texts = verses.map((alternatives) => alternatives.map(followWords).filter((w) => w.length));
    this.verse = Math.max(0, Math.min(from, verses.length - 1));
    if (now !== undefined) this.lastHeard = now;
  }

  /** The verse being read (its index in the passage). */
  get current() {
    return this.verse;
  }

  /** The verse on the screen was changed by hand (or a verse of it said): following goes on from there. */
  goTo(verse: number, now?: number) {
    this.verse = Math.max(0, Math.min(verse, this.texts.length - 1));
    if (now !== undefined) this.lastHeard = now;
  }

  /**
   * Words heard at `now` (seconds): a sentence or piece so far (sent again as
   * it grows, or as a second model hears it). The verse now being read, when
   * that moved on; else undefined. Only while the passage is being read: the
   * verse being read heard within READING_GAP seconds (of its going up, or of
   * moving on). Once that's passed (the sermon went on), only the verse being
   * read, heard again, takes it up again: a phrase of the next one in passing
   * doesn't.
   */
  hear(text: string, now = 0): number | undefined {
    const heard = followWords(text);
    let moved: number | undefined;
    // a piece read late may hold two verses' beginnings: on as far as it goes
    for (let step = 0; step < 4; step++) {
      const { inThis, next } = this.match(heard);
      const reading = this.lastHeard === -Infinity || now - this.lastHeard <= READING_GAP || inThis;
      if (inThis) this.lastHeard = now;
      if (next === undefined || !reading) break;
      moved = this.verse = next;
      this.lastHeard = now;
    }
    return moved;
  }

  /** Whether words heard are of the verse being read; and the next verse, if a run of them (the latest first) is in it and not in this one. */
  private match(heard: string[]): { inThis: boolean; next?: number } {
    const next = this.verse + 1;
    const has = (verse: number, run: string[]) =>
      verse < this.texts.length && this.texts[verse]!.some((words) => words.some((_, j) => j + run.length <= words.length && run.every((x, k) => nearly(x, words[j + k]!))));
    // runs of the words heard, in order: three words, or two long ones
    const runs: string[][] = [];
    for (let i = 0; i < heard.length; i++)
      for (const r of RUNS) {
        const run = heard.slice(i, i + r.words);
        if (run.length === r.words && run.join("").length >= r.letters) runs.push(run);
      }
    const inThis = runs.some((run) => has(this.verse, run));
    // the latest words first
    for (const run of runs.reverse()) if (!has(this.verse, run) && has(next, run)) return { inThis, next };
    return { inThis };
  }
}
