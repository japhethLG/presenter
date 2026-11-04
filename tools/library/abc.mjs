// Song lyrics from ABC music files, as the Open Hymnal Project writes them
// (openhymnal.org; a mirror is github.com/mzealey/openhymnal). The words sit
// under the melody as syllables, one per note:
//
//   [V: S1V1]  D | G2 B/G/ | B2 A | G2 E | D2 D |
//   w: 1.~A- maz- ing * grace! How sweet the sound That
//   w: 2.~'Twas grace that * taught my heart to fear, And
//
// Each music line has a w: line per verse, so verse n is the n-th w: line of
// every block, joined. A block with one w: line while the others have several
// is a refrain. W: lines after the music are further verses, already in lines.
// The metre (%OHMETRICAL 8 6 8 6: syllables per line) splits a verse back into
// the poem's lines.

/** A song in the app's shape (packages/core/src/model.ts), or null when the file has no words, or words not in the public domain. */
export function songFromAbc(text, id) {
  const lines = text.split(/\r?\n/);
  const header = (key) =>
    lines
      .filter((l) => l.startsWith(`${key}:`))
      .map((l) =>
        l
          .slice(key.length + 1)
          .replace(/%.*$/, "")
          .trim(),
      );
  const title = header("T")[0];
  if (!title) return null;
  const credits = header("C");
  const copyright = credits.filter((c) => /copyright/i.test(c)).join(" ");
  // modern words that are free to use but not public domain are left out
  if (
    !/public domain/i.test(copyright) ||
    /(words|lyrics)[^.]*:\s*copyright|words copyright: copyright|this hymn \(lyrics/i.test(
      copyright,
    )
  )
    return null;

  const words =
    credits
      .find((c) => /^words:/i.test(c))
      ?.replace(/^words:\s*/i, "")
      .replace(/\s+/g, " ")
      .replace(/\.$/, "") ?? "";
  const category = /^%OHCATEGORY (.*)/m.exec(text)?.[1]?.trim();
  const metre = /^%OHMETRICAL (.*)/m.exec(text)?.[1]?.trim() ?? "";

  // the w: blocks under the first voice that has words
  const blocks = [];
  let voice = null;
  let wordsVoice = null;
  let block = null;
  for (const raw of lines) {
    const l = raw.replace(/\s+%.*$/, "");
    const v = /^\s*\[?V:\s*([^\]\s]+)/.exec(l);
    if (v) voice = v[1];
    if (/^w:/.test(l)) {
      wordsVoice ??= voice;
      if (voice !== wordsVoice) continue;
      if (!block) {
        block = [];
        blocks.push(block);
      }
      block.push(l.slice(2));
    } else if (l.trim() && !/^%/.test(l)) block = null;
  }
  const verseCount = Math.max(0, ...blocks.map((b) => b.length));
  const verses = Array.from({ length: verseCount }, () => []);
  const refrain = [];
  for (const b of blocks) {
    if (b.length === 1 && verseCount > 1) append(refrain, syllables(b[0]));
    else {
      for (const [i, l] of b.entries()) append(verses[i], syllables(l));
    }
  }

  // The refrain's first words often share a music line with the end of verse 1,
  // written there only: verse 1 then runs longer than the others by them.
  if (refrain.length && verses.length > 1) {
    const others = verses.slice(1).map((v) => v.length);
    const usual = others[0];
    if (
      others.every((n) => n === usual) &&
      verses[0].length > usual &&
      verses[0][usual]?.startsWord
    )
      refrain.unshift(...verses[0].splice(usual));
  }

  const meter = metreList(metre);
  const sections = [];
  verses.forEach((syl, i) => {
    if (!syl.length) return;
    sections.push({ label: `Verse ${i + 1}`, lines: toLines(syl, meter) });
    if (i === 0 && refrain.length) sections.push({ label: "Chorus", lines: toLines(refrain, []) });
  });
  // further verses, after the music
  let extra = null;
  for (const l of header("W")) {
    const m = /^(\d+)\.\s*(.*)$/.exec(l);
    if (m) {
      extra = { label: `Verse ${m[1]}`, lines: [] };
      sections.push(extra);
    }
    const line = tidy(m ? m[2] : l);
    // some W: lines hold two of the poem's lines
    if (line && extra) extra.lines.push(...(line.length > 44 ? byPunctuation(line) : [line]));
  }
  const kept = sections.filter((s) => s.lines.length);
  if (!kept.length) return null;
  return {
    id,
    title: tidy(title),
    author: words,
    copyright: "Public Domain",
    administrator: "",
    ccli: "",
    tags: ["Hymn", category && titleCase(category)].filter(Boolean).join(", "),
    sections: kept,
  };
}

/** Adds a line's syllables to a verse: a word split across music lines ("suc-" … "cessive") stays one. */
function append(verse, more) {
  if (verse.at(-1)?.joinsNext && more[0]) more[0].startsWord = false;
  verse.push(...more);
}

/** A w: line's syllables: { text, startsWord, joinsNext }, the verse number dropped. */
export function syllables(line) {
  const out = [];
  let joinNext = false;
  for (let token of line.trim().split(/\s+/)) {
    token = token.replace(/\\-/g, "\u0000").replace(/[*_|]/g, "");
    if (!token) continue;
    const parts = token.split("-");
    parts.forEach((p, i) => {
      if (!p) return;
      out.push({
        // biome-ignore lint/suspicious/noControlCharactersInRegex: NUL marks a hyphen held in a syllable
        text: p.replace(/\u0000/g, "-").replace(/~/g, " "),
        startsWord: i === 0 && !joinNext,
      });
    });
    joinNext = token.endsWith("-");
    if (joinNext && out.length) out.at(-1).joinsNext = true;
  }
  if (out[0]) out[0].text = out[0].text.replace(/^\s*\d+\.\s*/, "");
  return out.filter((s, i) => s.text || i > 0);
}

/** "8 7 8 7 D" → [8, 7, 8, 7, 8, 7, 8, 7]; nothing for an irregular metre. */
function metreList(metre) {
  const nums = (metre.match(/\d+/g) ?? []).map(Number);
  return /\bD\b/.test(metre) ? [...nums, ...nums] : nums;
}

/** Syllables into lines: by the metre when it fits the verse, else at punctuation. */
function toLines(syl, meter) {
  const total = syl.length;
  const sum = meter.reduce((a, b) => a + b, 0);
  if (sum && total % sum === 0) {
    const lines = [];
    let at = 0;
    let ok = true;
    for (let r = 0; r < total / sum && ok; r++)
      for (const n of meter) {
        const chunk = syl.slice(at, at + n);
        // a line must start a word, or the metre doesn't describe these words
        if (!chunk[0]?.startsWord) ok = false;
        lines.push(join(chunk));
        at += n;
      }
    if (ok && (at >= total || syl[at]?.startsWord)) return lines;
  }
  return byPunctuation(join(syl));
}

const join = (syl) => tidy(syl.map((s, i) => (i > 0 && s.startsWord ? " " : "") + s.text).join(""));
const tidy = (s) =>
  s
    .replace(/\s+/g, " ")
    .replace(/\s+([,;:.!?])/g, "$1")
    .trim();

/**
 * A verse into lines where the metre can't: a hymn's lines start with a
 * capital, so a line ends at punctuation followed by one ("…the dying, Snatch
 * them…"), or at punctuation once it is long, or at a word when longer still.
 */
function byPunctuation(text) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  words.forEach((word, i) => {
    line = line ? `${line} ${word}` : word;
    const next = words[i + 1];
    const punct = /[,;:.!?]['"]?$/.test(word);
    const bare = next?.replace(/^['"(‘“]+/, "").replace(/[^\w']+$/, "") ?? "";
    const capital = /^[A-Z]/.test(bare);
    // names of God, "I" and the like are capitalised mid-line too
    const lineStart = capital && !MIDLINE.has(bare) && !/^I('|$)/.test(bare);
    if (
      !next ||
      (punct && capital && line.length >= 12) ||
      (lineStart && line.length >= 16) ||
      (punct && line.length >= 40) ||
      line.length >= 52
    ) {
      lines.push(line);
      line = "";
    }
  });
  // a word or two left over goes back on the line before
  for (let i = lines.length - 1; i > 0; i--)
    if (lines[i].length < 12) lines.splice(i - 1, 2, `${lines[i - 1]} ${lines[i]}`);
  return lines;
}

const MIDLINE = new Set(
  "God Lord Jesus Christ Christ's God's Lord's Jesus' He Him His Himself Thee Thou Thy Thine Thyself O Spirit Father Son Savior Saviour King Lamb Holy Ghost Name Word Love Light Jerusalem Zion Israel Heaven Heav'n Satan Mary Bethlehem Israel's Zion's Alleluia Hallelujah Amen Emmanuel Immanuel Redeemer Master Shepherd Prince Highest Almighty Deo Gloria Dominus Domine".split(
    " ",
  ),
);

const SMALL = new Set(["and", "of", "the", "in", "to", "a", "for", "on"]);
const titleCase = (s) =>
  s
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
