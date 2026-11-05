// The list of songs (/songs): searched by title and words, filtered by collection. Signed in with
// the church's account (when it lets the page add songs), a song can be added from here.
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { account, signOut } from "../shared/data/sync.ts";
import { plain } from "./data.ts";
import { OfflineNote, useSongs } from "./SongsLayout.tsx";
import { ActionButton, Chip, LinkButton } from "./ui/Buttons.tsx";
import { Empty, Note, Page } from "./ui/Page.tsx";

/** `missing`: the address named a song the page doesn't have (any more). */
export function SongList({ missing = false }: { missing?: boolean }) {
  const navigate = useNavigate();
  const { page, query, setQuery, filter, setFilter, editor, checkEditor } = useSongs();
  useEffect(() => {
    if (!missing) document.title = "Songs";
  }, [missing]);
  const q = plain(query);
  const shown = useMemo(() => {
    const ids =
      filter === "all"
        ? null
        : new Set(page.collections.find((c) => c.id === filter)?.songIds ?? []);
    return page.songs.filter(
      (s) =>
        (!ids || ids.has(s.id)) &&
        (!q ||
          plain(s.title).includes(q) ||
          s.sections.some((x) => x.lines.some((l) => plain(l).includes(q)))),
    );
  }, [page, filter, q]);

  return (
    <Page>
      <header className="sticky top-0 z-2 flex flex-col gap-2.5 bg-bg pt-[calc(12px+env(safe-area-inset-top))] pb-2.5">
        <div className="flex items-baseline gap-2">
          <h1 className="font-title text-[20px] tracking-tight">Songs</h1>
          {/* a span in the title row is in the subtle colour and size, as the old .choir-title span was */}
          <span className="flex-1 text-fg-subtle text-meta" />
          {editor && (
            <ActionButton onClick={() => void navigate({ to: "/songs/new" })}>
              + Add a song
            </ActionButton>
          )}
        </div>
        <input
          className="h-10.5 w-full rounded-xl border border-line bg-surface px-3 py-0"
          type="search"
          aria-label="Search the songs"
          placeholder="Search titles and words"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {page.collections.some((c) => c.songIds.length) && (
          <nav
            className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="Collections"
          >
            <Chip aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              All
            </Chip>
            {page.collections
              .filter((c) => c.songIds.length)
              .map((c) => (
                <Chip key={c.id} aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                  {c.title}
                </Chip>
              ))}
          </nav>
        )}
      </header>
      <OfflineNote />
      {missing && <Note>That song isn't here any more.</Note>}
      {page.songs.length === 0 ? (
        <Empty>No songs yet.</Empty>
      ) : (
        <ul
          className="m-0 list-none overflow-hidden rounded-2xl border border-line bg-surface p-0"
          aria-label="Songs"
        >
          {shown.map((s) => (
            <li key={s.id} className="not-first:border-t not-first:border-t-line">
              <Link
                className="flex flex-col gap-0.5 px-3.5 py-3 text-inherit no-underline active:bg-surface-2"
                to="/songs/$songId"
                params={{ songId: s.id }}
                data-testid="choir-song"
              >
                <span>{s.title}</span>
                <span className="truncate text-fg-subtle text-meta">{s.sections[0]?.lines[0]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {page.songs.length > 0 && !shown.length && (
        <Empty>No song has “{query.trim()}” in its title or words.</Empty>
      )}
      <p className="mt-7 text-center text-fg-subtle text-md">
        {shown.length < page.songs.length
          ? `${shown.length} of ${page.songs.length} songs`
          : `${page.songs.length} ${page.songs.length === 1 ? "song" : "songs"}`}
        {" · "}
        {account() ? (
          <>
            signed in as {account()!.name} ·{" "}
            <LinkButton onClick={() => void signOut().then(checkEditor)}>Sign out</LinkButton>
          </>
        ) : (
          <LinkButton onClick={() => void navigate({ to: "/songs/sign-in" })}>
            Sign in to add songs
          </LinkButton>
        )}
      </p>
    </Page>
  );
}
