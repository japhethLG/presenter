// Bibles from open formats, kept in the app's own: a JSON of the books and
// their verses (stored gzipped). Read from Zefania XML, the format most free
// Bibles are published in (e.g. the Cebuano Ang Biblia on SourceForge's
// zefania-sharp). The app opens it into the same shape as an .ewb Bible.
import type { EwBible } from "./ew/bible.ts";
import type { BibleBook, Verse } from "./model.ts";
import { child, children, parseXml, type XmlElement } from "./xml.ts";

export interface OpenBible {
  format: "presenter-bible-1";
  name: string;
  abbrev: string;
  language: string;
  copyright: string;
  books: { number: number; name: string; abbrev: string; chapters: string[][] }[];
}

/** Reads a Zefania XML Bible; book names come from the file, else from the language's usual ones. */
export function readZefania(xml: string): OpenBible {
  const root = parseXml(xml.replace(/^﻿/, "")).children.find((c) => c.name === "XMLBIBLE");
  if (!root) throw new Error("not a Zefania XML Bible (no XMLBIBLE)");
  const info = child(root, "INFORMATION");
  const field = (name: string) => child(info, name)?.text.trim() ?? "";
  const language = (field("language") || root.attrs.language || "").toLowerCase();
  const names = BOOK_NAMES[language] ?? BOOK_NAMES.en!;
  // a verse's words, styled parts included; a leading ¶ marks a paragraph, not a word
  const verseText = (v: XmlElement) =>
    v.textContent
      .replace(/^\s*¶\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
  const books = children(root, "BIBLEBOOK").map((b) => {
    const number = Number(b.attrs.bnumber);
    const chapters: string[][] = [];
    for (const c of children(b, "CHAPTER")) {
      const verses: string[] = [];
      for (const v of children(c, "VERS")) verses[Number(v.attrs.vnumber) - 1] = verseText(v);
      chapters[Number(c.attrs.cnumber) - 1] = Array.from(verses, (t) => t ?? "");
    }
    const [name, abbrev] = names[number - 1] ?? [
      b.attrs.bname ?? `Book ${number}`,
      b.attrs.bsname ?? "",
    ];
    return {
      number,
      name: b.attrs.bname || name,
      abbrev: b.attrs.bsname || abbrev,
      chapters: Array.from(chapters, (c) => c ?? []),
    };
  });
  if (!books.length) throw new Error("not a Zefania XML Bible (no books)");
  const name = field("title") || root.attrs.biblename || "Bible";
  return {
    format: "presenter-bible-1",
    name,
    abbrev:
      field("identifier") ||
      name
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .toUpperCase(),
    language,
    copyright: field("rights"),
    books,
  };
}

/** An open Bible in the shape the app reads Bibles in (as readEwb's). */
export function openBible(b: OpenBible): EwBible {
  const books: BibleBook[] = b.books.map((x) => ({
    number: x.number,
    name: x.name,
    abbrev: x.abbrev,
    chapters: x.chapters.map((c) => c.length),
  }));
  const cache = new Map<number, Verse[]>();
  const bookVerses = (number: number): Verse[] => {
    let verses = cache.get(number);
    if (!verses) {
      const book = b.books.find((x) => x.number === number);
      verses = book
        ? book.chapters
            .flatMap((c, ci) =>
              c.map((text, vi) => ({ book: number, chapter: ci + 1, verse: vi + 1, text })),
            )
            .filter((v) => v.text)
        : [];
      cache.set(number, verses);
    }
    return verses;
  };
  return {
    name: b.name,
    abbrev: b.abbrev,
    language: b.language,
    copyright: b.copyright,
    books,
    bookVerses,
    verse: (ref) =>
      bookVerses(ref.book).find((v) => v.chapter === ref.chapter && v.verse === ref.verse),
  };
}

// The 66 books, in the usual order, by language: name and abbreviation.
const EN = `Genesis Gen|Exodus Exod|Leviticus Lev|Numbers Num|Deuteronomy Deut|Joshua Josh|Judges Judg|Ruth Ruth|1 Samuel 1Sam|2 Samuel 2Sam|1 Kings 1Kgs|2 Kings 2Kgs|1 Chronicles 1Chr|2 Chronicles 2Chr|Ezra Ezra|Nehemiah Neh|Esther Esth|Job Job|Psalms Ps|Proverbs Prov|Ecclesiastes Eccl|Song of Solomon Song|Isaiah Isa|Jeremiah Jer|Lamentations Lam|Ezekiel Ezek|Daniel Dan|Hosea Hos|Joel Joel|Amos Amos|Obadiah Obad|Jonah Jonah|Micah Mic|Nahum Nah|Habakkuk Hab|Zephaniah Zeph|Haggai Hag|Zechariah Zech|Malachi Mal|Matthew Matt|Mark Mark|Luke Luke|John John|Acts Acts|Romans Rom|1 Corinthians 1Cor|2 Corinthians 2Cor|Galatians Gal|Ephesians Eph|Philippians Phil|Colossians Col|1 Thessalonians 1Thess|2 Thessalonians 2Thess|1 Timothy 1Tim|2 Timothy 2Tim|Titus Titus|Philemon Phlm|Hebrews Heb|James Jas|1 Peter 1Pet|2 Peter 2Pet|1 John 1John|2 John 2John|3 John 3John|Jude Jude|Revelation Rev`;
// Ang Biblia (1917), as the Philippine Bible Society names them; Revelation is "Bugna".
const CEB = `Genesis Gen|Exodo Exo|Levitico Lev|Numeros Num|Deuteronomio Deut|Josue Jos|Mga Maghuhukom Maghu|Ruth Ruth|1 Samuel 1Sam|2 Samuel 2Sam|1 Mga Hari 1Har|2 Mga Hari 2Har|1 Mga Cronicas 1Cro|2 Mga Cronicas 2Cro|Esdras Esd|Nehemias Neh|Ester Est|Job Job|Mga Salmo Sal|Mga Proverbio Prov|Ecclesiastes Ecl|Ang Awit ni Salomon Awit|Isaias Isa|Jeremias Jer|Mga Lamentaciones Lam|Ezequiel Eze|Daniel Dan|Oseas Ose|Joel Joel|Amos Amos|Abdias Abd|Jonas Jon|Miqueas Miq|Nahum Nah|Habacuc Hab|Sofonias Sof|Hageo Hag|Zacarias Zac|Malaquias Mal|Mateo Mat|Marcos Mar|Lucas Luc|Juan Juan|Mga Buhat Buh|Mga Taga-Roma Rom|1 Mga Taga-Corinto 1Cor|2 Mga Taga-Corinto 2Cor|Mga Taga-Galacia Gal|Mga Taga-Efeso Efe|Mga Taga-Filipos Fil|Mga Taga-Colosas Col|1 Mga Taga-Tesalonica 1Tes|2 Mga Taga-Tesalonica 2Tes|1 Timoteo 1Tim|2 Timoteo 2Tim|Tito Tit|Filemon Flm|Mga Hebreohanon Heb|Santiago Sant|1 Pedro 1Ped|2 Pedro 2Ped|1 Juan 1Jn|2 Juan 2Jn|3 Juan 3Jn|Judas Jud|Bugna Bug`;
const table = (s: string) =>
  s.split("|").map((x) => {
    const i = x.lastIndexOf(" ");
    return [x.slice(0, i), x.slice(i + 1)] as [string, string];
  });
export const BOOK_NAMES: Record<string, [string, string][]> = {
  en: table(EN),
  eng: table(EN),
  ceb: table(CEB),
};
