// Verses quoted without their reference: "happy is the man that findeth
// wisdom" is Proverbs 3:13. The words heard are matched against the Bible's
// own, three words at a time; runs of three that many verses share ("and the
// lord", "it came to pass") count for little or nothing, so a match needs
// several of a verse's rarer runs. Recognition gets a word wrong here and
// there, which costs a run or two, not the match.
import type { Verse, VerseRef } from "./model.ts";

export interface Quoted {
  ref: VerseRef;
  /** The last verse when the words heard run on into the next ones. */
  to?: number;
  /** Where in the text: [start, end) of the words that matched. */
  start: number;
  end: number;
  /** How sure: the weight of the runs matched (3 is the least that counts). */
  score: number;
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface Word {
  word: string;
  start: number;
  end: number;
}

/** Words said as one that the KJV writes as two ("happy is every one that retaineth her", "for ever"). */
const TWO: Record<string, string[]> = {
  everyone: ["every", "one"],
  anyone: ["any", "one"],
  forever: ["for", "ever"],
  forevermore: ["for", "evermore"],
  today: ["to", "day"],
  tomorrow: ["to", "morrow"],
};

function wordsOf(text: string): Word[] {
  const out: Word[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)) {
    const word = plain(m[0]).replace(/['’]/g, "");
    for (const w of TWO[word] ?? [word])
      out.push({ word: w, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** A run of three words, as a number (FNV-1a). */
function run(a: string, b: string, c: string): number {
  let h = 0x811c9dc5;
  const s = `${a} ${b} ${c}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Words that say a verse comes next: "the Bible says", "it is written", "ang Bibliya nag-ingon". */
const SAYS =
  /\b(?:(?:bible|scriptures?|word|bibliya|biblia)\s+(?:says|said|saith|tells us|declares|nag-?ingon|miingon|nagaingon)|it is written)\s*(?:this|that)?[\s,:;"“]*$/i;

/** Past this many verses, a run says nothing about which verse it is. */
const COMMON = 40;

export class VerseIndex {
  private readonly refs: VerseRef[] = [];
  /** Each run's verses (indexes into refs), runs in more than COMMON verses left out. */
  private readonly verses = new Map<number, number[]>();
  /** The runs left out: in a quote, they don't break its row ("happy is every one that retaineth her": "every one that" is in hundreds). */
  private readonly common = new Set<number>();

  constructor(all: Iterable<Verse>) {
    const runs = new Map<number, number[]>();
    for (const v of all) {
      const i = this.refs.push({ book: v.book, chapter: v.chapter, verse: v.verse }) - 1;
      const w = wordsOf(v.text).map((x) => x.word);
      const seen = new Set<number>();
      for (let k = 0; k + 2 < w.length; k++) {
        const r = run(w[k]!, w[k + 1]!, w[k + 2]!);
        if (seen.has(r)) continue;
        seen.add(r);
        const list = runs.get(r);
        if (!list) runs.set(r, [i]);
        else if (list.length <= COMMON) list.push(i);
      }
    }
    for (const [r, list] of runs)
      if (list.length <= COMMON) this.verses.set(r, list);
      else this.common.add(r);
  }

  /** The verses quoted in `text`, best first, each at most once; a quote over consecutive verses is one, with `to`. */
  find(text: string): Quoted[] {
    const w = wordsOf(text);
    // per verse: its score, and where in the text its runs were
    // per verse, also where its longest row of runs began
    const hits = new Map<
      number,
      {
        score: number;
        start: number;
        end: number;
        last: number;
        row: number;
        most: number;
        rowFrom: number;
        from: number;
      }
    >();
    const runs = w.slice(2).map((_, k) => run(w[k]!.word, w[k + 1]!.word, w[k + 2]!.word));
    // runs k after `last`, the ones between too common to tell (two at most)
    const onFrom = (last: number, k: number) =>
      k - last <= 3 && runs.slice(last + 1, k).every((r) => this.common.has(r));
    for (let k = 0; k < runs.length; k++) {
      const list = this.verses.get(runs[k]!);
      if (!list) continue;
      // a run in one verse is worth 1; in 40, a little
      const weight = 1 / Math.sqrt(list.length);
      for (const i of list) {
        const h = hits.get(i);
        if (!h)
          hits.set(i, {
            score: weight,
            start: w[k]!.start,
            end: w[k + 2]!.end,
            last: k,
            row: 1,
            most: 1,
            rowFrom: w[k]!.start,
            from: w[k]!.start,
          });
        else {
          h.score += weight;
          h.end = w[k + 2]!.end;
          h.row = onFrom(h.last, k) ? h.row + 1 : 1;
          if (h.row === 1) h.rowFrom = w[k]!.start;
          if (h.row > h.most) {
            h.most = h.row;
            h.from = h.rowFrom;
          }
          h.last = k;
        }
      }
    }
    const found = [...hits]
      // its words said in a row, five at least (three runs), not a few of them here and there; less sure of which verse, after "the Bible says"
      .filter(
        ([, h]) =>
          h.most >= 3 &&
          (h.score >= 3 ||
            (h.score >= 1.5 && SAYS.test(text.slice(Math.max(0, h.from - 40), h.from)))),
      )
      .sort((a, b) => b[1].score - a[1].score)
      .map(
        ([i, h]): Quoted => ({ ref: this.refs[i]!, start: h.start, end: h.end, score: h.score }),
      );
    // the same words matching several verses (parallel passages): only the best; next verses quoted on: one range
    const out: Quoted[] = [];
    for (const q of found) {
      const next = out.find(
        (o) =>
          o.ref.book === q.ref.book &&
          o.ref.chapter === q.ref.chapter &&
          (o.to ?? o.ref.verse) + 1 === q.ref.verse,
      );
      const prev = out.find(
        (o) =>
          o.ref.book === q.ref.book &&
          o.ref.chapter === q.ref.chapter &&
          o.ref.verse - 1 === q.ref.verse,
      );
      if (next || prev) {
        const o = (next ?? prev)!;
        if (next) o.to = q.ref.verse;
        else {
          o.to ??= o.ref.verse;
          o.ref = q.ref;
        }
        o.start = Math.min(o.start, q.start);
        o.end = Math.max(o.end, q.end);
        continue;
      }
      if (out.some((o) => q.start < o.end && o.start < q.end)) continue;
      out.push(q);
    }
    return out;
  }
}
