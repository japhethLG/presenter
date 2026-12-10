// Scripture: type a reference, or pick the book, chapter and verses; or type words of a verse to find it.
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Download, Ellipsis, Plus, Trash2, CornerDownRight } from "lucide-react";
import {
  completeBook,
  findBook,
  formatRef,
  passageRef,
  searchText,
  VerseSearch,
  parsePassage,
  type BibleBook,
  type EwBible,
} from "@presenter/core";
import { lastShownVerse, onShownVerse, type ShownVerse, typedVerse } from "../state/shownVerse.ts";
import {
  BG_CLEAR,
  Button,
  cn,
  Empty,
  EmptyActions,
  Eyebrow,
  ICON,
  IconButton,
  Input,
  Menu,
  Select,
  TEXT,
  useInlineCompletion,
} from "../../shared/ui/index.ts";
import type { LibraryProps, NewItem } from "./types.ts";
import { HINT, HINT_WARN, SEARCH, TOOLBAR } from "./classes.ts";

/** A column of the picker: books, chapters or verses, a line between them. */
const COLUMN = "min-h-0 overflow-auto pt-2 px-3 pb-3";
const NEXT_COLUMN = "border-l border-l-surface-0";
/** A column's title. */
const COLUMN_TITLE = "block mt-1 mb-1.5 mx-0";
/**
 * A book: a quiet row, accent-soft while chosen. Its pointer rule outranked the chosen one and
 * `button:active`, so under the pointer it is surface-2, chosen or pressed too.
 */
const BOOK = cn(
  "w-full justify-start h-6.5 px-2 border-0 border-none border-current",
  "enabled:hover:bg-surface-2 enabled:hover:active:bg-surface-2",
  "aria-pressed:bg-accent-soft aria-pressed:bg-position-[initial] aria-pressed:text-fg",
);
/** The chapters' or verses' numbers. */
const NUMBERS = "grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1";
/**
 * A number, accent while chosen; chosen, it stays so under the pointer and pressed (its rule came
 * after `button:hover` and `button:active`, at the same specificity).
 */
const NUMBER = cn(
  "p-0 text-sm tabular-nums text-fg-muted",
  "aria-pressed:bg-accent-fill aria-pressed:border-accent-fill aria-pressed:text-white",
  "aria-pressed:enabled:hover:bg-accent-fill aria-pressed:enabled:active:bg-accent-fill",
);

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
  // a book's name begun: the rest of it, greyed, for Tab or → ("gen" → "Genesis ")
  const completion = useInlineCompletion({
    value: ref,
    complete: (v) => (bible ? completeBook(v, bible.books) : undefined),
    onAccept: (name) => choose(`${name} `),
    onKeyDown: (e) => e.key === "Enter" && add(),
  });
  if (!bible)
    return (
      <Empty icon={BookOpen} title="No Bibles yet">
        Import EasyWorship Bibles (.ewb files), or free Bibles in Zefania XML (.xml files).
        <EmptyActions>
          <Button type="button" variant="primary" onClick={onImport}>
            <Download {...ICON} aria-hidden /> Import files…
          </Button>
        </EmptyActions>
      </Empty>
    );
  const passage = parsePassage(ref, bible.books);
  /** A passage typed or picked, as an item: in its proper form ("genisis 1 1" is Genesis 1:1). */
  const item = (text = ref): Extract<NewItem, { type: "scripture" }> | undefined => {
    const p = parsePassage(text, bible.books);
    if (!p) return undefined;
    const at = passageRef(p, bible.books);
    return {
      type: "scripture",
      bibleId: bible.abbrev,
      passage: at,
      title: `${at} (${bible.abbrev})`,
    };
  };
  const add = () => {
    const it = item();
    if (it) onAdd(it);
  };
  /** Sets the reference, and previews it when it is a passage. */
  const choose = (text: string) => {
    setRef(text);
    typedVerse({ bibleId: bible.abbrev, passage: text });
    const it = item(text);
    if (it) onPreview({ ...it, title: it.passage });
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
      <div data-slot="library-toolbar" className={TOOLBAR}>
        <Select
          aria-label="Bible"
          value={bible.abbrev}
          onChange={(e) => setBibleId(e.target.value)}
        >
          {ids.map((id) => (
            <option key={id} value={id}>
              {bibles.get(id)!.name}
            </option>
          ))}
        </Select>
        {bible.abbrev === defaultBible && <span className={TEXT.muted}>Default</span>}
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
        <div className={cn(SEARCH, "relative")}>
          <Input
            className="w-full"
            aria-label="Reference"
            placeholder="Reference (Jn 3:16-18) or words of a verse"
            value={ref}
            onChange={(e) => choose(e.target.value)}
            {...completion.inputProps}
          />
          {completion.ghost}
        </div>
        <Button type="button" variant="primary" disabled={!passage} onClick={add}>
          <Plus {...ICON} aria-hidden /> Add to schedule
        </Button>
      </div>
      <p className={cn(HINT, (notFound || (results && !results.total)) && HINT_WARN)}>
        {results
          ? results.total === 0
            ? `No verse in ${bible.name} has these words.`
            : results.total > results.found.length
              ? `${results.total} verses have these words: the first ${results.found.length}, the words in a row first. Add a word to narrow it.`
              : `${results.total === 1 ? "1 verse has" : `${results.total} verses have`} these words. Click to preview, double-click to add to the schedule.`
          : passage
            ? "Enter adds it to the schedule. Shift-click a verse to pick a range."
            : completion.completion
              ? `Tab takes ${completion.completion}.`
              : notFound
                ? "Not a passage in this Bible."
                : ref.trim()
                  ? "Pick a chapter."
                  : "Type a reference, or pick a book, chapter and verses."}
      </p>
      {results ? (
        <ul
          className="list-none m-0 pt-0 px-2 pb-2 flex-1 min-h-0 overflow-y-auto flex flex-col"
          aria-label="Verses found"
        >
          {results.found.map(({ verse: v }) => {
            const at = refOf(v);
            return (
              <li
                key={`${v.book}-${v.chapter}-${v.verse}`}
                className="flex items-start gap-1 border-b border-b-line"
                data-testid="verse-found"
              >
                <Button
                  type="button"
                  data-slot="verse-result-main"
                  className={cn(
                    "flex-1 min-w-0 h-auto grid grid-cols-[9.5em_1fr] gap-2.5 py-1.75 px-1.5",
                    "text-left whitespace-normal border-0 border-none border-current",
                    BG_CLEAR,
                  )}
                  title="Click to preview; double-click to add to the schedule"
                  onClick={() => item(at) && onPreview({ ...item(at)!, title: at } as NewItem)}
                  onDoubleClick={() => item(at) && onAdd(item(at)!)}
                >
                  <span
                    data-slot="verse-result-ref"
                    className="font-semibold whitespace-nowrap tabular-nums"
                  >
                    {at}
                  </span>
                  <span
                    className={cn(
                      "text-fg-muted leading-[1.45]",
                      "[&_mark]:bg-transparent [&_mark]:bg-position-[0_0] [&_mark]:text-fg [&_mark]:font-semibold",
                    )}
                  >
                    {marked(v.text, ref)}
                  </span>
                </Button>
                <IconButton
                  className="mt-1"
                  icon={CornerDownRight}
                  label={`Open ${at} in its chapter`}
                  onClick={() => choose(at)}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-[minmax(160px,220px)_minmax(0,1fr)_minmax(0,1fr)] border-t border-t-surface-0">
          <div
            className={cn(COLUMN, "pt-2 px-1 pb-3 [&>div+div]:mt-2.5")}
            role="group"
            aria-label="Books"
          >
            {[
              ["Old Testament", bible.books.slice(0, half)],
              ["New Testament", bible.books.slice(half)],
            ].map(([title, list]) =>
              (list as BibleBook[]).length ? (
                <div key={title as string}>
                  <Eyebrow as="h4" className={cn(COLUMN_TITLE, "py-0 px-2")}>
                    {title as string}
                  </Eyebrow>
                  {(list as BibleBook[]).map((b) => (
                    <Button
                      key={b.number}
                      type="button"
                      variant="ghost"
                      className={BOOK}
                      aria-pressed={book?.number === b.number}
                      onClick={() => choose(`${b.name} `)}
                    >
                      {b.name}
                    </Button>
                  ))}
                </div>
              ) : null,
            )}
          </div>
          <div className={cn(COLUMN, NEXT_COLUMN)} role="group" aria-label="Chapters">
            <Eyebrow as="h4" className={COLUMN_TITLE}>
              {book ? `${book.name}: chapter` : "Chapter"}
            </Eyebrow>
            {book && (
              <div className={NUMBERS}>
                {book.chapters.map((_, i) => (
                  <Button
                    key={i}
                    type="button"
                    className={NUMBER}
                    aria-pressed={chapter === i + 1}
                    onClick={() => choose(`${book.name} ${i + 1}`)}
                  >
                    {i + 1}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <div className={cn(COLUMN, NEXT_COLUMN)} role="group" aria-label="Verses">
            <Eyebrow as="h4" className={COLUMN_TITLE}>
              {book && chapter ? `${book.name} ${chapter}: verse` : "Verse"}
            </Eyebrow>
            {book && chapter && (
              <div className={NUMBERS}>
                {Array.from({ length: book.chapters[chapter - 1] ?? 0 }, (_, i) => i + 1).map(
                  (v) => (
                    <Button
                      key={v}
                      type="button"
                      className={NUMBER}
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
                    </Button>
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
