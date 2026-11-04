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
import type { Song } from "@ewport/core";
import type { Collection } from "../../shared/data/store.ts";
import { startDrag } from "../state/drag.ts";
import { Empty, ICON, IconButton, Menu, type MenuEntry } from "../../shared/ui/index.ts";
import type { NewItem, LibraryProps } from "./types.ts";
import { plain, tagsOf } from "./text.ts";
import { type Filter, SongFilters } from "./SongFilters.tsx";

const songItem = (s: Song): NewItem => ({ type: "song", songId: s.id, title: s.title });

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
        <span className="empty-actions">
          <button type="button" className="primary" onClick={onImport}>
            <Download {...ICON} aria-hidden /> Import files…
          </button>
          <button type="button" onClick={onImportFolder}>
            <FolderInput {...ICON} aria-hidden /> Import profile folder…
          </button>
          <button type="button" onClick={onImportLyrics}>
            <FileText {...ICON} aria-hidden /> From a lyric sheet…
          </button>
          <button type="button" onClick={() => onEditSong(null)}>
            <Plus {...ICON} aria-hidden /> New song
          </button>
        </span>
      </Empty>
    );
  const where =
    filter.kind === "collection" && collection
      ? ` in ${collection.title}`
      : filter.kind === "tag"
        ? ` tagged ${filter.tag}`
        : "";
  return (
    <div className="songs-split">
      <SongFilters
        {...props}
        filter={collection || filter.kind !== "collection" ? filter : { kind: "all" }}
        setFilter={setFilter}
      />
      <div className="songs-main">
        <div className="library-toolbar">
          <input
            className="search"
            type="search"
            aria-label="Search songs"
            placeholder="Search titles and lyrics"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="muted count">
            {q || pool !== songs ? `${shown.length} of ${songs.length}` : `${songs.length} songs`}
          </span>
          <button type="button" title="Songs from a Word file of lyrics" onClick={onImportLyrics}>
            <FileText {...ICON} aria-hidden /> From a lyric sheet…
          </button>
          <button type="button" onClick={() => onEditSong(null)}>
            <Plus {...ICON} aria-hidden /> New song
          </button>
        </div>
        {chosen.length > 1 && (
          <div className="selection-bar" role="toolbar" aria-label="Selected songs">
            <span data-testid="selected-count">{chosen.length} selected</span>
            <span className="spacer" />
            <button type="button" onClick={() => onAddAll(chosen.map(songItem))}>
              <Plus {...ICON} aria-hidden /> Add to schedule
            </button>
            <Menu
              label="Add the selected songs to a collection"
              align="end"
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
            <button type="button" className="danger" onClick={() => onDeleteSongs(chosen)}>
              <Trash2 {...ICON} aria-hidden /> Delete
            </button>
            <IconButton
              icon={X}
              label="Clear the selection"
              onClick={() => setSelected(new Set())}
            />
          </div>
        )}
        <div className="library-body">
          <table className="list">
            <colgroup>
              <col className="wide" />
              <col />
              <col />
              <col className="row-actions" />
            </colgroup>
            <thead>
              <tr>
                <th>Title</th>
                <th>Author</th>
                <th>Copyright</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map(({ song: s, line }) => (
                <tr
                  key={s.id}
                  data-testid="song-row"
                  aria-selected={selected.has(s.id)}
                  draggable
                  onDragStart={(e) => startDrag(e, { kind: "new", item: songItem(s) })}
                  // shift-click selects rows, not their text
                  onMouseDown={(e) => e.shiftKey && e.preventDefault()}
                  onClick={(e) => pick(e, s)}
                  onDoubleClick={() => onAdd(songItem(s))}
                >
                  <td>
                    <span data-testid="song-title">{s.title}</span>
                    {s.links?.length ? (
                      <Link2
                        size={12}
                        strokeWidth={1.75}
                        className="row-mark"
                        aria-label="Has links"
                      />
                    ) : null}
                    {line && <span className="match"> · {line}</span>}
                  </td>
                  <td>{s.author}</td>
                  <td>{s.copyright}</td>
                  <td className="row-actions">
                    <div className="row-buttons">
                      <IconButton
                        icon={Plus}
                        label="Add to schedule"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAdd(songItem(s));
                        }}
                      />
                      <IconButton
                        icon={Pencil}
                        label="Edit song"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditSong(s);
                        }}
                      />
                      <span
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                      >
                        <Menu
                          label={`Actions for ${s.title}`}
                          align="end"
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
            <p className="empty">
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
