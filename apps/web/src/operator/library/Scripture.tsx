// Scripture: type a reference, or pick the book, chapter and verses; or type words of a verse to find it.
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Download, Ellipsis, Plus, Trash2, CornerDownRight } from "lucide-react";
import {
  findBook,
  formatRef,
  searchText,
  VerseSearch,
  parsePassage,
  type BibleBook,
  type EwBible,
} from "@ewport/core";
import { lastShownVerse, onShownVerse, type ShownVerse, typedVerse } from "../state/shownVerse.ts";
import { Empty, ICON, IconButton, Menu } from "../../shared/ui/index.ts";
import type { LibraryProps, NewItem } from "./types.ts";

/** Each Bible's verses, ready to search by their words (made the first time a search needs them). */
const searches = new WeakMap<EwBible, VerseSearch>();
const searchOf = (bible: EwBible) => {
  let s = searches.get(bible);
  if (!s) {
    s = new VerseSearch(bible.books.flatMap((b) => bible.bookVerses(b.number)));
    searches.set(bible, s);
  }
  return s;
};
/** A verse's text, the words searched for marked. */
function marked(text: string, query: string): ReactNode[] {
  const words = searchText(query).trim().split(" ").filter(Boolean);
  if (!words.length) return [text];
  const out: ReactNode[] = [];
  // a word of the text whose plain form begins with a word searched for
  for (const [i, part] of text.split(/([\p{L}\p{N}’']+)/u).entries()) {
    const plain = searchText(part).trim();
    out.push(
      i % 2 && plain && words.some((w) => plain.startsWith(w)) ? <mark key={i}>{part}</mark> : part,
    );
  }
  return out;
}

export function Scripture({
  bibles,
  defaultBible,
  onPreview,
  onAdd,
  onImport,
  onDeleteBible,
  onSetDefaultBible,
}: LibraryProps) {
  const ids = [...bibles.keys()].sort();
  // the default Bible, until another is picked here
  // the passage last shown from elsewhere (listening, the History), or typed here: in the box, so the verse before or after is a click away
  const valid = (s: ShownVerse | undefined) => {
    const b = s && bibles.get(s.bibleId);
    return b && parsePassage(s.passage, b.books) ? s : undefined;
  };
  const [bibleId, setBibleId] = useState<string | undefined>(
    () => valid(lastShownVerse())?.bibleId,
  );
  const [ref, setRef] = useState(() => valid(lastShownVerse())?.passage ?? "");
  useEffect(
    () =>
      onShownVerse((s) => {
        if (!valid(s)) return;
        setBibleId(s.bibleId);
        setRef(s.passage);
      }),
    [bibles],
  );
  const bible =
    (bibleId && bibles.get(bibleId)) || bibles.get(defaultBible ?? "") || bibles.get(ids[0] ?? "");
  if (!bible)
    return (
      <Empty icon={BookOpen} title="No Bibles yet">
        Import EasyWorship Bibles (.ewb files), or free Bibles in Zefania XML (.xml files).
        <span className="empty-actions">
          <button type="button" className="primary" onClick={onImport}>
            <Download {...ICON} aria-hidden /> Import files…
          </button>
        </span>
      </Empty>
    );
  const passage = parsePassage(ref, bible.books);
  const item = (text = ref): NewItem | undefined =>
    parsePassage(text, bible.books)
      ? {
          type: "scripture",
          bibleId: bible.abbrev,
          passage: text.trim(),
          title: `${text.trim()} (${bible.abbrev})`,
        }
      : undefined;
  /** Sets the reference, and previews it when it is a passage. */
  const choose = (text: string) => {
    setRef(text);
    typedVerse({ bibleId: bible.abbrev, passage: text });
    const it = item(text);
    if (it) onPreview({ ...it, title: text.trim() } as NewItem);
  };
  // the book being picked: the passage's, or one typed without a chapter yet
  const book = passage
    ? bible.books.find((b) => b.number === passage.book)
    : findBook(ref.replace(/[\d:\-\s]+$/, ""), bible.books);
  const chapter = passage?.from.chapter;
  const inPassage = (v: number) =>
    passage &&
    chapter !== undefined &&
    passage.from.chapter === passage.to.chapter &&
    passage.from.chapter === chapter &&
    v >= passage.from.verse &&
    v <= passage.to.verse;
  const half = Math.min(39, bible.books.length);
  // words typed, not a reference, nor a book's name begun: the verses that have them
  const searching = !passage && !book && /\p{L}{3}/u.test(ref);
  // (after the early return above: no hook; the Bible's index is made once, a search of it takes a few ms)
  const results = searching ? searchOf(bible).find(ref) : undefined;
  const refOf = (v: { book: number; chapter: number; verse: number }) => formatRef(v, bible.books);
  // a chapter or verse number typed that this book doesn't have (a book name alone is still being typed)
  const notFound =
    !searching &&
    Boolean(ref.trim()) &&
    !passage &&
    (!book || /\d/.test(ref.replace(/^\s*\d\s*/, "")));

  return (
    <>
      <div className="library-toolbar">
        <select
          aria-label="Bible"
          value={bible.abbrev}
          onChange={(e) => setBibleId(e.target.value)}
        >
          {ids.map((id) => (
            <option key={id} value={id}>
              {bibles.get(id)!.name}
            </option>
          ))}
        </select>
        {bible.abbrev === defaultBible && <span className="muted">Default</span>}
        <Menu
          label="Bible actions"
          trigger={<Ellipsis {...ICON} aria-hidden />}
          entries={[
            {
              label: "Set as default",
              disabled: bible.abbrev === defaultBible,
              onSelect: () => onSetDefaultBible(bible.abbrev),
            },
            { label: "Import Bibles…", icon: Download, onSelect: onImport },
            "separator",
            {
              label: `Delete ${bible.name}`,
              icon: Trash2,
              danger: true,
              onSelect: () => onDeleteBible(bible.abbrev),
            },
          ]}
        />
        <input
          className="search"
          aria-label="Reference"
          placeholder="Reference (Jn 3:16-18) or words of a verse"
          value={ref}
          onChange={(e) => choose(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && item() && onAdd(item()!)}
        />
        <button
          type="button"
          className="primary"
          disabled={!passage}
          onClick={() => item() && onAdd(item()!)}
        >
          <Plus {...ICON} aria-hidden /> Add to schedule
        </button>
      </div>
      <p className={`hint ${notFound || (results && !results.total) ? "warn" : ""}`}>
        {results
          ? results.total === 0
            ? `No verse in ${bible.name} has these words.`
            : results.total > results.found.length
              ? `${results.total} verses have these words: the first ${results.found.length}, the words in a row first. Add a word to narrow it.`
              : `${results.total === 1 ? "1 verse has" : `${results.total} verses have`} these words. Click to preview, double-click to add to the schedule.`
          : passage
            ? "Enter adds it to the schedule. Shift-click a verse to pick a range."
            : notFound
              ? "Not a passage in this Bible."
              : ref.trim()
                ? "Pick a chapter."
                : "Type a reference, or pick a book, chapter and verses."}
      </p>
      {results ? (
        <ul className="verse-results" aria-label="Verses found">
          {results.found.map(({ verse: v }) => {
            const at = refOf(v);
            return (
              <li
                key={`${v.book}-${v.chapter}-${v.verse}`}
                className="verse-result"
                data-testid="verse-found"
              >
                <button
                  type="button"
                  className="verse-result-main"
                  title="Click to preview; double-click to add to the schedule"
                  onClick={() => item(at) && onPreview({ ...item(at)!, title: at } as NewItem)}
                  onDoubleClick={() => item(at) && onAdd(item(at)!)}
                >
                  <span className="verse-result-ref">{at}</span>
                  <span className="verse-result-text">{marked(v.text, ref)}</span>
                </button>
                <IconButton
                  icon={CornerDownRight}
                  label={`Open ${at} in its chapter`}
                  onClick={() => choose(at)}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="picker">
          <div className="picker-col books-col" role="group" aria-label="Books">
            {[
              ["Old Testament", bible.books.slice(0, half)],
              ["New Testament", bible.books.slice(half)],
            ].map(([title, list]) =>
              (list as BibleBook[]).length ? (
                <div key={title as string}>
                  <h4 className="eyebrow">{title as string}</h4>
                  {(list as BibleBook[]).map((b) => (
                    <button
                      key={b.number}
                      type="button"
                      className="pick-row"
                      aria-pressed={book?.number === b.number}
                      onClick={() => choose(`${b.name} `)}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              ) : null,
            )}
          </div>
          <div className="picker-col" role="group" aria-label="Chapters">
            <h4 className="eyebrow">{book ? `${book.name}: chapter` : "Chapter"}</h4>
            {book && (
              <div className="numbers">
                {book.chapters.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={chapter === i + 1}
                    onClick={() => choose(`${book.name} ${i + 1}`)}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="picker-col" role="group" aria-label="Verses">
            <h4 className="eyebrow">
              {book && chapter ? `${book.name} ${chapter}: verse` : "Verse"}
            </h4>
            {book && chapter && (
              <div className="numbers">
                {Array.from({ length: book.chapters[chapter - 1] ?? 0 }, (_, i) => i + 1).map(
                  (v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={
                        Boolean(inPassage(v)) &&
                        Boolean(
                          passage &&
                            (passage.from.verse !== 1 ||
                              passage.to.verse !== book.chapters[chapter - 1]),
                        )
                      }
                      onClick={(e) => {
                        const from = passage?.from.verse;
                        choose(
                          e.shiftKey && from !== undefined && v > from
                            ? `${book.name} ${chapter}:${from}-${v}`
                            : `${book.name} ${chapter}:${v}`,
                        );
                      }}
                    >
                      {v}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
