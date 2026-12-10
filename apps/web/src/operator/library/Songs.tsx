import { useMemo, useState } from "react";
import {
  Download,
  Ellipsis,
  FileText,
  Link2,
  FolderInput,
  FolderMinus,
  FolderPlus,
  ListMusic,
  Music,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { completeTitle, type Song } from "@presenter/core";
import type { Collection } from "../../shared/data/store.ts";
import { startDrag } from "../state/drag.ts";
import {
  Button,
  cn,
  Empty,
  EmptyActions,
  ICON,
  IconButton,
  Input,
  Menu,
  type MenuEntry,
  Spacer,
  TEXT,
  useInlineCompletion,
} from "../../shared/ui/index.ts";
import type { NewItem, LibraryProps } from "./types.ts";
import { plain, tagsOf } from "./text.ts";
import { type Filter, SongFilters } from "./SongFilters.tsx";
import { BODY, COUNT, HINT, SEARCH, TOOLBAR } from "./classes.ts";

const songItem = (s: Song): NewItem => ({ type: "song", songId: s.id, title: s.title });

/** A cell: one line, ended in "…"; the first column in the body colour. */
const TD = "h-7.5 py-0 px-3 whitespace-nowrap overflow-hidden text-ellipsis text-fg-muted";
/** A column's heading, staying at the top as the rows scroll. */
const TH = cn(
  "sticky top-0 z-1 h-7 py-0 px-3 text-left text-xs font-semibold tracking-[0.04em] uppercase",
  "text-fg-subtle bg-surface-1 [box-shadow:inset_0_-1px_0_var(--surface-0)]",
);
/** The last column, of the row's buttons. */
const ACTIONS = "w-28 text-right pr-1.5";
/** A row's buttons, all the same size. */
const ROW_BUTTON = "w-6.5 h-6.5";
/** A menu's button with words, not just an icon. */
const LABELLED_TRIGGER =
  "w-auto px-2.5 gap-1.5 bg-surface-2 bg-position-[initial] border-line-strong text-fg";

/** The lyric line that matched a search, for showing beside the title. */
function matchingLine(song: Song, q: string) {
  for (const section of song.sections)
    for (const line of section.lines) if (plain(line).includes(q)) return line;
  return undefined;
}

export function Songs(props: LibraryProps) {
  const {
    songs,
    collections,
    onPreview,
    onAdd,
    onAddAll,
    onEditSong,
    onSaveCollection,
    onDeleteSongs,
    onImport,
    onImportFolder,
    onImportLyrics,
  } = props;
  const [query, setQuery] = useState("");
  // the selected songs; the last one clicked is where a shift-click range starts
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const collection =
    filter.kind === "collection" ? collections.find((c) => c.id === filter.id) : undefined;
  // a collection deleted (here or on another computer) falls back to all songs
  const pool = useMemo(() => {
    if (filter.kind === "collection") {
      const ids = new Set(collection?.songIds ?? []);
      return collection ? songs.filter((s) => ids.has(s.id)) : songs;
    }
    if (filter.kind === "tag")
      return songs.filter((s) =>
        tagsOf(s).some((t) => t.toLowerCase() === filter.tag.toLowerCase()),
      );
    return songs;
  }, [songs, filter, collection]);
  // a title begun: the rest of it, greyed, for Tab or → (among the songs the filter shows)
  const completion = useInlineCompletion({
    value: query,
    complete: (v) =>
      completeTitle(
        v,
        pool.map((s) => s.title),
      ),
    onAccept: setQuery,
  });
  const q = plain(query);
  const shown = useMemo(() => {
    if (!q) return pool.map((song) => ({ song, line: undefined }));
    // titles first, then songs whose lyrics contain the words
    const byTitle = pool.filter((s) => plain(s.title).includes(q));
    const byWords = pool
      .filter((s) => !byTitle.includes(s))
      .map((song) => ({ song, line: matchingLine(song, q) }))
      .filter((x) => x.line);
    return [...byTitle.map((song) => ({ song, line: undefined })), ...byWords];
  }, [pool, q]);
  const sorted = [...collections].sort((a, b) => a.title.localeCompare(b.title));
  const toggleIn = (c: Collection, s: Song) =>
    onSaveCollection({
      ...c,
      songIds: c.songIds.includes(s.id)
        ? c.songIds.filter((id) => id !== s.id)
        : [...c.songIds, s.id],
    });
  /** A click picks one song and previews it; ⌘/Ctrl-click adds or drops one; shift-click takes the songs between. */
  const pick = (e: React.MouseEvent, s: Song) => {
    if (e.metaKey || e.ctrlKey) {
      const next = new Set(selected);
      next.has(s.id) ? next.delete(s.id) : next.add(s.id);
      setSelected(next);
      setAnchor(s.id);
    } else if (e.shiftKey && anchor) {
      const ids = shown.map((x) => x.song.id);
      const [from, to] = [ids.indexOf(anchor), ids.indexOf(s.id)].sort((x, y) => x - y) as [
        number,
        number,
      ];
      setSelected(new Set(from < 0 ? [s.id] : ids.slice(from, to + 1)));
    } else {
      setSelected(new Set([s.id]));
      setAnchor(s.id);
      onPreview(songItem(s));
    }
  };
  // what is selected among the songs shown (a search or filter may hide some)
  const chosen = shown.map((x) => x.song).filter((s) => selected.has(s.id));
  if (songs.length === 0)
    return (
      <Empty icon={Music} title="No songs yet">
        Bring in your EasyWorship songs, themes and media (a package or a whole profile folder), or
        write one.
        <EmptyActions>
          <Button type="button" variant="primary" onClick={onImport}>
            <Download {...ICON} aria-hidden /> Import files…
          </Button>
          <Button type="button" onClick={onImportFolder}>
            <FolderInput {...ICON} aria-hidden /> Import profile folder…
          </Button>
          <Button type="button" onClick={onImportLyrics}>
            <FileText {...ICON} aria-hidden /> From a lyric sheet…
          </Button>
          <Button type="button" onClick={() => onEditSong(null)}>
            <Plus {...ICON} aria-hidden /> New song
          </Button>
        </EmptyActions>
      </Empty>
    );
  const where =
    filter.kind === "collection" && collection
      ? ` in ${collection.title}`
      : filter.kind === "tag"
        ? ` tagged ${filter.tag}`
        : "";
  return (
    <div className="flex-1 min-h-0 flex">
      <SongFilters
        {...props}
        filter={collection || filter.kind !== "collection" ? filter : { kind: "all" }}
        setFilter={setFilter}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <div data-slot="library-toolbar" className={TOOLBAR}>
          <div className={cn(SEARCH, "relative")}>
            <Input
              className="w-full"
              type="search"
              aria-label="Search songs"
              placeholder="Search titles and lyrics"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              {...completion.inputProps}
            />
            {completion.ghost}
          </div>
          <span className={cn(TEXT.muted, COUNT)}>
            {q || pool !== songs ? `${shown.length} of ${songs.length}` : `${songs.length} songs`}
          </span>
          <Button type="button" title="Songs from a Word file of lyrics" onClick={onImportLyrics}>
            <FileText {...ICON} aria-hidden /> From a lyric sheet…
          </Button>
          <Button type="button" onClick={() => onEditSong(null)}>
            <Plus {...ICON} aria-hidden /> New song
          </Button>
        </div>
        {chosen.length > 1 && (
          <div
            data-slot="selection-bar"
            className="flex-none flex items-center gap-2 py-1.5 px-3 bg-accent-soft border-b border-b-surface-0"
            role="toolbar"
            aria-label="Selected songs"
          >
            <span data-testid="selected-count">{chosen.length} selected</span>
            <Spacer />
            <Button type="button" onClick={() => onAddAll(chosen.map(songItem))}>
              <Plus {...ICON} aria-hidden /> Add to schedule
            </Button>
            <Menu
              label="Add the selected songs to a collection"
              align="end"
              triggerClassName={LABELLED_TRIGGER}
              trigger={
                <>
                  <FolderPlus {...ICON} aria-hidden /> Add to collection
                </>
              }
              entries={
                sorted.length
                  ? sorted.map((c) => ({
                      label: c.title,
                      icon: ListMusic,
                      onSelect: () =>
                        onSaveCollection({
                          ...c,
                          songIds: [...new Set([...c.songIds, ...chosen.map((s) => s.id)])],
                        }),
                    }))
                  : [
                      {
                        label: "No collections yet: make one on the left",
                        disabled: true,
                        onSelect: () => {},
                      },
                    ]
              }
            />
            <Button type="button" variant="danger" onClick={() => onDeleteSongs(chosen)}>
              <Trash2 {...ICON} aria-hidden /> Delete
            </Button>
            <IconButton
              icon={X}
              label="Clear the selection"
              onClick={() => setSelected(new Set())}
            />
          </div>
        )}
        <div className={BODY}>
          <table className="border-collapse w-full table-fixed">
            <colgroup>
              <col className="w-[40%]" />
              <col />
              <col />
              <col className={ACTIONS} />
            </colgroup>
            <thead>
              <tr>
                <th className={TH}>Title</th>
                <th className={TH}>Author</th>
                <th className={TH}>Copyright</th>
                <th className={TH} />
              </tr>
            </thead>
            <tbody>
              {shown.map(({ song: s, line }) => (
                <tr
                  key={s.id}
                  data-testid="song-row"
                  className={cn(
                    "group/song cursor-grab hover:bg-surface-2",
                    // selected wins over the pointer (its rule came later)
                    "aria-selected:bg-accent-soft aria-selected:hover:bg-accent-soft",
                  )}
                  aria-selected={selected.has(s.id)}
                  draggable
                  onDragStart={(e) => startDrag(e, { kind: "new", item: songItem(s) })}
                  // shift-click selects rows, not their text
                  onMouseDown={(e) => e.shiftKey && e.preventDefault()}
                  onClick={(e) => pick(e, s)}
                  onDoubleClick={() => onAdd(songItem(s))}
                >
                  <td className={cn(TD, "text-fg")}>
                    <span data-testid="song-title">{s.title}</span>
                    {s.links?.length ? (
                      <Link2
                        size={12}
                        strokeWidth={1.75}
                        className="ml-1.5 align-[-1px] text-fg-subtle"
                        aria-label="Has links"
                      />
                    ) : null}
                    {line && <span className="text-fg-subtle"> · {line}</span>}
                  </td>
                  <td className={TD}>{s.author}</td>
                  <td className={TD}>{s.copyright}</td>
                  <td className={cn(TD, ACTIONS)}>
                    <div
                      data-slot="row-buttons"
                      className={cn(
                        "flex items-center justify-end gap-0.5 opacity-0",
                        "group-hover/song:opacity-100 group-focus-within/song:opacity-100",
                        "has-[[aria-expanded=true]]:opacity-100",
                      )}
                    >
                      <IconButton
                        icon={Plus}
                        label="Add to schedule"
                        className={ROW_BUTTON}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAdd(songItem(s));
                        }}
                      />
                      <IconButton
                        icon={Pencil}
                        label="Edit song"
                        className={ROW_BUTTON}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditSong(s);
                        }}
                      />
                      <span
                        className="flex"
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                      >
                        <Menu
                          label={`Actions for ${s.title}`}
                          align="end"
                          triggerClassName={ROW_BUTTON}
                          trigger={<Ellipsis {...ICON} aria-hidden />}
                          entries={[
                            ...(sorted.length
                              ? sorted.map((c): MenuEntry => {
                                  const inIt = c.songIds.includes(s.id);
                                  return {
                                    label: `${inIt ? "Remove from" : "Add to"} ${c.title}`,
                                    icon: inIt ? FolderMinus : FolderPlus,
                                    onSelect: () => toggleIn(c, s),
                                  };
                                })
                              : [
                                  {
                                    label: "No collections yet: make one on the left",
                                    disabled: true,
                                    onSelect: () => {},
                                  },
                                ]),
                            "separator",
                            {
                              label: "Delete song",
                              icon: Trash2,
                              danger: true,
                              onSelect: () => onDeleteSongs([s]),
                            },
                          ]}
                        />
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && (
            <p className={HINT}>
              {q
                ? `No song${where} has “${query.trim()}” in its title or words.`
                : filter.kind === "collection"
                  ? "This collection is empty. Drag songs onto it, or use a song's collection button."
                  : "No songs here."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
