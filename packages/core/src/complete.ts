// Inline completion for the search boxes: the rest of a song's title or a book's name, shown after
// what is typed, for Tab to take (apps/web/src/shared/ui/useInlineCompletion.tsx).
import type { BibleBook } from "./model.ts";
import { BOOK_NAMES } from "./openBible.ts";
import { bookRank } from "./scripture.ts";

/** A letter as it is compared: without case or accents ("É" is "e"). */
const plainChar = (c: string) => c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * What `candidate` adds to `typed`, if `typed` begins it: compared without case or accents, and a
 * space or a dot in the candidate may be left out ("1co" begins "1 Corinthians"). Undefined if it
 * doesn't begin it, or if there is nothing to add.
 */
export function completionOf(typed: string, candidate: string): string | undefined {
  let i = 0;
  for (const c of typed) {
    const want = plainChar(c);
    while (i < candidate.length && plainChar(candidate[i]!) !== want && /[\s.]/.test(candidate[i]!))
      i++;
    if (i >= candidate.length || plainChar(candidate[i]!) !== want) return undefined;
    i++;
  }
  return i < candidate.length ? candidate.slice(i) : undefined;
}

/**
 * The song title that `typed` begins: the shortest, then the first in order ("Amazing Grace" before
 * "Amazing Grace (My Chains Are Gone)"). Two letters at least.
 */
export function completeTitle(typed: string, titles: Iterable<string>): string | undefined {
  if (typed.trim().length < 2) return undefined;
  let best: string | undefined;
  for (const title of titles)
    if (
      completionOf(typed, title) !== undefined &&
      (!best ||
        title.length < best.length ||
        (title.length === best.length && title.localeCompare(best) < 0))
    )
      best = title;
  return best;
}

/**
 * A book's full name, for a reference being typed that is still only its book ("gen" → "Genesis",
 * "1 co" → "1 Corinthians", "sal" → "Salmo" in a Cebuano Bible): the Bible's own names, then the
 * English ones; when a few letters could be several books, the one most often read.
 */
export function completeBook(typed: string, books: BibleBook[]): string | undefined {
  // a book's name begun ("1 co"), nothing after it yet
  const name = typed.replace(/^\s*\d/, "");
  if (!/^\s*\p{L}/u.test(name) || /\d/.test(name)) return undefined;
  const names = (b: BibleBook, english?: string) =>
    [b.name, b.name.replace(/^(\d\s*)?(mga\s+(taga-)?|ang\s+)/i, "$1"), english].filter(
      (n): n is string => Boolean(n),
    );
  const english = BOOK_NAMES.en!;
  let best: { name: string; rank: number } | undefined;
  for (const b of books)
    for (const name of names(b, english[b.number - 1]?.[0])) {
      if (completionOf(typed.trimStart(), name) === undefined) continue;
      const r = bookRank(b.number);
      if (!best || r < best.rank) best = { name, rank: r };
      break;
    }
  return best?.name;
}
