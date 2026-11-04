import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Brush,
  Download,
  Ellipsis,
  FileDown,
  FilePen,
  FileText,
  ExternalLink,
  Link2,
  Film,
  FolderInput,
  FolderMinus,
  FolderPlus,
  ImageIcon,
  Library as LibraryIcon,
  ListMusic,
  Music,
  Palette,
  Pencil,
  Plus,
  Presentation as PresentationIcon,
  RotateCcw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
  CornerDownRight,
} from "lucide-react";
import {
  embedSlide,
  findBook,
  formatRef,
  searchText,
  VerseSearch,
  isBuiltIn,
  mediaSlide,
  parsePassage,
  presentationSlides,
  templateOf,
  templateSlide,
  themesOf,
  type BibleBook,
  type EwBible,
  type NewScheduleItem,
  type Presentation,
  type Song,
  type Theme,
} from "@ewport/core";
import type { Collection, Settings, StoredMedia } from "../store.ts";
import { openLink } from "../platform.ts";
import { LinkDialog } from "./LinkDialog.tsx";
import { SlideView } from "../SlideView.tsx";
import { accepts, dragged, startDrag } from "./drag.ts";
import { lastShownVerse, onShownVerse, type ShownVerse, typedVerse } from "./shownVerse.ts";
import { Empty, ICON, IconButton, Menu, type MenuEntry } from "./ui.tsx";

type Tab = "songs" | "scripture" | "presentations" | "media" | "themes";
type NewItem = NewScheduleItem;

/** What edits a kind of file here, and what draws a deck's slides (useOperator officeApps). */
export interface OfficeApps {
  editor(kind: "pptx" | "docx"): string;
  drawer: string;
}

export interface LibraryProps {
  songs: Song[];
  bibles: Map<string, EwBible>;
  media: string[];
  themes: Theme[];
  presentations: Presentation[];
  settings: Settings;
  collections: Collection[];
  onSaveCollection(collection: Collection): void;
  onDeleteCollection(collection: Collection): void;
  /** Show in Preview. */
  onPreview(item: NewItem): void;
  onAdd(item: NewItem): void;
  /** Adds several, in order. */
  onAddAll(items: NewItem[]): void;
  onSetDefaultTheme(theme: Theme): void;
  /** The default Bible (its abbreviation), and making another one so. */
  defaultBible: string | undefined;
  onSetDefaultBible(id: string): void;
  onApplyTheme(theme: Theme): void;
  /** Absent in the planner: the logo is the output's. */
  onSetLogo?(path: string): void;
  /** Opens the song editor; null for a new song. */
  onEditSong(song: Song | null): void;
  /** Opens the theme editor on a theme, or on a new one of a kind. */
  onEditTheme(theme: Theme | "song" | "scripture" | "presentation"): void;
  /** Opens the dialog that makes a slide template from a description, by AI. */
  onTemplateByAi(): void;
  /** A slide template, open in LibreOffice; a new one is a copy of the default one. */
  onEditTemplate(template: Theme | "new"): void;
  onRenameTemplate(template: Theme): void;
  /** A slide template from a presentation's look, opened in the theme editor. */
  onTemplateFrom(presentation: Presentation): void;
  onCopyTheme(theme: Theme): void;
  onDeleteSongs(songs: Song[]): void;
  onDeletePresentation(presentation: Presentation): void;
  /** Opens a presentation's file in LibreOffice (a new one's too): a deck's PowerPoint file, or the document its pages show. */
  onEditPresentation(presentation: Presentation): void;
  /** A deck drawn by LibreOffice: one made before that was, or one it couldn't draw then. */
  onDrawPresentation(presentation: Presentation): void;
  /** What edits and draws files here: PowerPoint and Word through the companion, where it can, else LibreOffice. */
  officeApps: OfficeApps;
  onRenamePresentation(presentation: Presentation): void;
  onNewPresentation(): void;
  /** Saves a presentation's file to the computer. */
  onDownloadOriginal(presentation: Presentation): void;
  /** Documents kept from deleted presentations (Media, Documents), and what can be done with them. */
  files: StoredMedia[];
  onDownloadFile(path: string): void;
  onImportFile(path: string): void;
  /** Slides and verses by AI from a library file (a document kept with its pages, or in Documents). */
  onAiFromFile(path: string): void;
  onDeleteFile(path: string): void;
  onDeleteBible(id: string): void;
  onDeleteMedia(path: string): void;
  onDeleteTheme(theme: Theme): void;
  /** Adds pictures and videos to the library; resolves to their paths. */
  onUploadMedia(files: File[]): Promise<string[]>;
  /** Videos and pages on other sites in the library, and what each adds to the schedule. */
  links: StoredMedia[];
  linkItem(link: StoredMedia): NewItem;
  /** Downloads a picture or video at a link into the library; resolves to its path. */
  onDownloadLink(url: string): Promise<string | null>;
  onAddLink(url: string, title: string): Promise<StoredMedia | null>;
  onDeleteLink(link: StoredMedia): void;
  /** Opens the theme editor on a new theme with this picture or video as its background. */
  onNewThemeWith(kind: "song" | "scripture", path: string): void;
  /** Open the file pickers for EasyWorship files and profile folders. */
  onImport(): void;
  onImportFolder(): void;
  /** Opens the file picker for lyric sheets, which become songs. */
  onImportLyrics(): void;
  /** Kept mounted but out of sight while an editor has its place, so its tab and search survive. */
  hidden?: boolean;
}

const songItem = (s: Song): NewItem => ({ type: "song", songId: s.id, title: s.title });
const presentationItem = (p: Presentation): NewItem => ({
  type: "presentation",
  presentationId: p.id,
  title: p.title,
});
const fileName = (path: string) => path.split("/").pop() ?? path;
const mediaItem = (path: string): NewItem => ({ type: "media", path, title: fileName(path) });
const isVideo = (path: string) => /\.(mp4|mov|webm|m4v)$/i.test(path);

const CARD_W = 168;

export function Library(props: LibraryProps) {
  const [tab, setTab] = useState<Tab>("songs");
  const count: Record<Tab, number> = {
    songs: props.songs.length,
    scripture: props.bibles.size,
    presentations: props.presentations.length,
    media: props.media.length + props.links.length,
    themes: props.themes.length + 2,
  };
  return (
    <section className="panel library" hidden={props.hidden}>
      <header className="panel-head library-head">
        <nav className="tabs" role="tablist" aria-label="Library">
          {(["songs", "scripture", "presentations", "media", "themes"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className="tab"
              onClick={() => setTab(t)}
            >
              {t[0]!.toUpperCase() + t.slice(1)}
              {count[t] > 0 && (
                <span className="tab-count" aria-hidden>
                  {count[t]}
                </span>
              )}
            </button>
          ))}
        </nav>
      </header>
      <div className="library-content" role="tabpanel">
        {tab === "songs" && <Songs {...props} />}
        {tab === "scripture" && <Scripture {...props} />}
        {tab === "presentations" && <Presentations {...props} />}
        {tab === "media" && <Media {...props} />}
        {tab === "themes" && <Themes {...props} />}
      </div>
    </section>
  );
}

/** A thumbnail with a title under it, for the media, presentation and theme grids. */
function Card({
  testId,
  thumb,
  title,
  meta,
  badge,
  actions,
  selected,
  ...rest
}: {
  testId: string;
  thumb: ReactNode;
  title: string;
  meta?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  selected?: boolean;
} & React.LiHTMLAttributes<HTMLLIElement> & { [data: `data-${string}`]: unknown }) {
  return (
    <li className="card" data-testid={testId} aria-selected={selected} {...rest}>
      <div className="card-thumb">
        {thumb}
        {badge && <span className="card-badge">{badge}</span>}
        {actions && <div className="card-actions">{actions}</div>}
      </div>
      <div className="card-text">
        <span className="card-title" title={title}>
          {title}
        </span>
        {meta && <span className="card-meta">{meta}</span>}
      </div>
    </li>
  );
}

// ---- songs

/** Text as search compares it: lower case, without punctuation ("holy holy" finds "Holy, Holy, Holy"). */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** The lyric line that matched a search, for showing beside the title. */
function matchingLine(song: Song, q: string) {
  for (const section of song.sections)
    for (const line of section.lines) if (plain(line).includes(q)) return line;
  return undefined;
}

/** A song's tags: EasyWorship keeps them as one line, separated by commas or semicolons. */
export const tagsOf = (song: Song) =>
  song.tags
    .split(/[,;]/)
    .map((t) => t.trim())
    .filter(Boolean);

type Filter = { kind: "all" } | { kind: "collection"; id: string } | { kind: "tag"; tag: string };

function Songs(props: LibraryProps) {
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

/** A name typed in place: Enter or leaving the field keeps it, Escape drops it. */
function NameInput({
  initial,
  label,
  onDone,
}: {
  initial: string;
  label: string;
  onDone(name: string | null): void;
}) {
  const [value, setValue] = useState(initial);
  const finish = () => onDone(value.trim() || null);
  return (
    <input
      className="name-input"
      aria-label={label}
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          onDone(null);
        }
      }}
    />
  );
}

/** The songs tab's left column: all songs, the collections (drop songs on them), the tags. */
function SongFilters({
  songs,
  collections,
  onSaveCollection,
  onDeleteCollection,
  filter,
  setFilter,
}: LibraryProps & { filter: Filter; setFilter(f: Filter): void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const tags = useMemo(() => {
    const count = new Map<string, number>();
    for (const s of songs)
      for (const t of new Set(tagsOf(s).map((x) => x.toLowerCase())))
        count.set(t, (count.get(t) ?? 0) + 1);
    const names = new Map(
      songs.flatMap((s) => tagsOf(s).map((t) => [t.toLowerCase(), t] as const)),
    );
    return [...count]
      .map(([key, n]) => ({ tag: names.get(key)!, n }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  }, [songs]);
  const known = new Set(songs.map((s) => s.id));
  const sorted = [...collections].sort((a, b) => a.title.localeCompare(b.title));
  const isOn = (f: Filter) => JSON.stringify(f) === JSON.stringify(filter);
  const create = (title: string | null) => {
    setEditing(null);
    if (!title) return;
    const c = { id: crypto.randomUUID(), title, songIds: [] };
    onSaveCollection(c);
    setFilter({ kind: "collection", id: c.id });
  };
  return (
    <nav className="song-filters" aria-label="Song filters">
      <button
        type="button"
        className="filter"
        aria-pressed={isOn({ kind: "all" })}
        onClick={() => setFilter({ kind: "all" })}
      >
        <LibraryIcon {...ICON} aria-hidden /> <span className="filter-name">All songs</span>{" "}
        <span className="filter-count">{songs.length}</span>
      </button>
      <div className="filter-head">
        <span>Collections</span>
        <IconButton icon={Plus} label="New collection" onClick={() => setEditing("new")} />
      </div>
      <ul className="filter-list">
        {sorted.map((c) =>
          editing === c.id ? (
            <li key={c.id}>
              <NameInput
                initial={c.title}
                label="Collection name"
                onDone={(title) => {
                  setEditing(null);
                  if (title) onSaveCollection({ ...c, title });
                }}
              />
            </li>
          ) : (
            <li
              key={c.id}
              className="filter-item"
              data-testid="collection"
              data-drop={dropOn === c.id || undefined}
              onDragOver={(e) => {
                if (!accepts(e)) return;
                e.preventDefault();
                setDropOn(c.id);
              }}
              onDragLeave={() => setDropOn(null)}
              onDrop={(e) => {
                setDropOn(null);
                const what = dragged(e);
                if (what?.kind !== "new" || what.item.type !== "song") return;
                e.preventDefault();
                const id = what.item.songId;
                if (!c.songIds.includes(id))
                  onSaveCollection({ ...c, songIds: [...c.songIds, id] });
              }}
            >
              <button
                type="button"
                className="filter"
                aria-pressed={isOn({ kind: "collection", id: c.id })}
                onClick={() => setFilter({ kind: "collection", id: c.id })}
              >
                <ListMusic {...ICON} aria-hidden /> <span className="filter-name">{c.title}</span>
                <span className="filter-count">
                  {c.songIds.filter((id) => known.has(id)).length}
                </span>
              </button>
              <Menu
                label={`Actions for ${c.title}`}
                align="end"
                trigger={<Ellipsis {...ICON} aria-hidden />}
                entries={[
                  { label: "Rename", icon: Pencil, onSelect: () => setEditing(c.id) },
                  "separator",
                  {
                    label: "Delete",
                    icon: Trash2,
                    danger: true,
                    onSelect: () => {
                      if (
                        confirm(
                          `Delete the collection "${c.title}"? Its songs stay in the library.`,
                        )
                      ) {
                        onDeleteCollection(c);
                        if (isOn({ kind: "collection", id: c.id })) setFilter({ kind: "all" });
                      }
                    },
                  },
                ]}
              />
            </li>
          ),
        )}
        {editing === "new" && (
          <li>
            <NameInput initial="" label="Collection name" onDone={create} />
          </li>
        )}
        {sorted.length === 0 && editing !== "new" && (
          <li className="filter-hint">
            Group songs for a season or a team: Christmas, Youth, Communion.
          </li>
        )}
      </ul>
      {tags.length > 0 && (
        <>
          <div className="filter-head">
            <span>Tags</span>
          </div>
          <ul className="filter-list">
            {tags.map(({ tag, n }) => (
              <li key={tag} className="filter-item">
                <button
                  type="button"
                  className="filter"
                  aria-pressed={isOn({ kind: "tag", tag })}
                  onClick={() => setFilter({ kind: "tag", tag })}
                >
                  <Tag {...ICON} aria-hidden /> <span className="filter-name">{tag}</span>{" "}
                  <span className="filter-count">{n}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}

// ---- scripture: type a reference, or pick the book, chapter and verses; or type words of a verse to find it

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

function Scripture({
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

// ---- presentations

function Presentations({
  presentations,
  onPreview,
  onAdd,
  onImport,
  onDeletePresentation,
  onDownloadOriginal,
  onEditPresentation,
  onDrawPresentation,
  onRenamePresentation,
  onNewPresentation,
  onTemplateFrom,
  onAiFromFile,
  officeApps,
}: LibraryProps) {
  if (!presentations.length)
    return (
      <Empty icon={PresentationIcon} title="No presentations yet">
        Import PowerPoint, Word or PDF files, or an EasyWorship package or profile, or make one.
        <span className="empty-actions">
          <button type="button" className="primary" onClick={onImport}>
            <Download {...ICON} aria-hidden /> Import files…
          </button>
          <button type="button" onClick={onNewPresentation}>
            <Plus {...ICON} aria-hidden /> New presentation
          </button>
        </span>
      </Empty>
    );
  return (
    <div className="library-body">
      <div className="library-toolbar">
        <span className="muted count">
          {presentations.length} {presentations.length === 1 ? "presentation" : "presentations"}
        </span>
        <span className="spacer" />
        <button type="button" onClick={onNewPresentation}>
          <Plus {...ICON} aria-hidden /> New presentation
        </button>
      </div>
      <ul className="card-grid">
        {presentations.map((p) => (
          <Card
            key={p.id}
            testId="presentation-item"
            title={p.title}
            meta={
              <span data-testid="slide-count">
                {p.slides.length} {p.slides.length === 1 ? "slide" : "slides"}
              </span>
            }
            thumb={
              <SlideView
                slide={presentationSlides(p)[0] ?? null}
                theme={null}
                width={CARD_W}
                still
              />
            }
            actions={
              <>
                <IconButton
                  icon={Plus}
                  label="Add to schedule"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdd(presentationItem(p));
                  }}
                />
                <CardMenu
                  label={`Actions for ${p.title}`}
                  entries={[
                    // in Office or LibreOffice: a deck's PowerPoint file; a document's pages, the document, when it was kept
                    ...(!p.slides.some((s) => s.page) ||
                    (p.source && /\.(docx|pptx)$/i.test(p.source))
                      ? [
                          {
                            label: `Edit in ${officeApps.editor(p.slides.some((s) => s.page) && /\.docx$/i.test(p.source ?? "") ? "docx" : "pptx")}`,
                            icon: Pencil,
                            onSelect: () => onEditPresentation(p),
                          },
                        ]
                      : []),
                    // a deck with slides not drawn yet (but those with a video, which neither draws)
                    ...(p.slides.some((s) => !s.page && !s.drawn && s.background?.kind !== "video")
                      ? [
                          {
                            label: `Draw with ${officeApps.drawer}`,
                            icon: Brush,
                            onSelect: () => onDrawPresentation(p),
                          },
                        ]
                      : []),
                    { label: "Rename…", icon: FilePen, onSelect: () => onRenamePresentation(p) },
                    // a document's pages, its original kept: its slides and verses by AI, any time
                    ...(p.slides.some((s) => s.page) && p.source && /\.(docx|pdf)$/i.test(p.source)
                      ? [
                          {
                            label: "Slides and verses from it (AI)…",
                            icon: Sparkles,
                            onSelect: () => onAiFromFile(p.source!),
                          },
                        ]
                      : []),
                    // a deck's look, for slides made later
                    ...(p.slides.some((s) => !s.kind && !s.page && s.texts.length)
                      ? [
                          {
                            label: "Make a template from its look",
                            icon: Palette,
                            onSelect: () => onTemplateFrom(p),
                          },
                        ]
                      : []),
                    ...(p.source
                      ? [
                          {
                            label: "Download the file",
                            icon: FileDown,
                            hint: p.source.split(".").pop()!.toUpperCase(),
                            onSelect: () => onDownloadOriginal(p),
                          },
                        ]
                      : []),
                    "separator",
                    {
                      label: "Delete",
                      icon: Trash2,
                      danger: true,
                      onSelect: () => onDeletePresentation(p),
                    },
                  ]}
                />
              </>
            }
            draggable
            onDragStart={(e) => startDrag(e, { kind: "new", item: presentationItem(p) })}
            onClick={() => onPreview(presentationItem(p))}
            onDoubleClick={() => onAdd(presentationItem(p))}
          />
        ))}
      </ul>
    </div>
  );
}

// ---- media

/** What the media tab and the theme editor's picker take: the pictures and videos browsers show. */
export const MEDIA_ACCEPT = ".jpg,.jpeg,.png,.gif,.bmp,.svg,.webp,.avif,.mp4,.m4v,.mov,.webm";
/** A drag carrying files from the computer (not something dragged inside the app). */
export const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

/** A card's menu, kept from starting the card's own click and double-click. */
function CardMenu({ label, entries }: { label: string; entries: MenuEntry[] }) {
  return (
    <span onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <Menu
        label={label}
        className="card-menu"
        align="end"
        trigger={<Ellipsis {...ICON} aria-hidden />}
        entries={entries}
      />
    </span>
  );
}

function Media({
  media,
  links,
  linkItem,
  settings,
  onPreview,
  onAdd,
  onSetLogo,
  onUploadMedia,
  onDeleteMedia,
  onNewThemeWith,
  onDownloadLink,
  onAddLink,
  onDeleteLink,
  files,
  onDownloadFile,
  onImportFile,
  onDeleteFile,
  onAiFromFile,
}: LibraryProps) {
  const [filter, setFilter] = useState<"all" | "pictures" | "videos" | "links" | "documents">(
    "all",
  );
  const [dropping, setDropping] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const shown =
    filter === "links" || filter === "documents"
      ? []
      : media.filter((m) => filter === "all" || (filter === "videos") === isVideo(m));
  const shownLinks = filter === "all" || filter === "links" ? links : [];
  const shownFiles = filter === "all" || filter === "documents" ? files : [];
  const addLink = (
    <button type="button" onClick={() => setLinkOpen(true)}>
      <Link2 {...ICON} aria-hidden /> Add a link…
    </button>
  );
  const linkDialog = linkOpen && (
    <LinkDialog
      onDownload={onDownloadLink}
      onAdd={async (url, title, schedule) => {
        const link = await onAddLink(url, title);
        if (link && schedule) onAdd(linkItem(link));
      }}
      onClose={() => setLinkOpen(false)}
    />
  );
  const add = (
    <>
      <button
        type="button"
        className={media.length ? undefined : "primary"}
        onClick={() => input.current?.click()}
      >
        <Upload {...ICON} aria-hidden /> Add pictures and videos…
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Add pictures and videos"
        accept={MEDIA_ACCEPT}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void onUploadMedia(files);
        }}
      />
    </>
  );
  return (
    <div
      className="media-tab"
      data-dropping={dropping || undefined}
      onDragOver={(e) => {
        if (hasFiles(e)) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={(e) =>
        !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)
      }
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        void onUploadMedia([...e.dataTransfer.files]);
      }}
    >
      {linkDialog}
      {!media.length && !links.length && !files.length ? (
        <Empty icon={ImageIcon} title="No pictures or videos yet">
          Add pictures and videos to show them, or to use them as theme backgrounds. You can also
          drop files here, or add a link to a video on YouTube, Facebook or Vimeo.
          <span className="empty-actions">
            {add}
            {addLink}
          </span>
        </Empty>
      ) : (
        <>
          <div className="library-toolbar">
            <div className="segmented" role="radiogroup" aria-label="Show">
              {(
                [
                  "all",
                  "pictures",
                  "videos",
                  "links",
                  ...(files.length ? (["documents"] as const) : []),
                ] as const
              ).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={filter === f}
                  onClick={() => setFilter(f)}
                >
                  {f[0]!.toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <span className="spacer" />
            <span className="muted">Double-click to add to the schedule, or drop files here</span>
            {add}
            {addLink}
          </div>
          <div className="library-body">
            <ul className="card-grid">
              {shown.map((path) => (
                <Card
                  key={path}
                  testId="media-item"
                  title={fileName(path)}
                  meta={
                    isVideo(path) ? (
                      <>
                        <Film size={12} aria-hidden /> Video
                      </>
                    ) : (
                      <>
                        <ImageIcon size={12} aria-hidden /> Picture
                      </>
                    )
                  }
                  badge={settings.logo === path ? "Logo" : undefined}
                  thumb={<SlideView slide={mediaSlide(path)} theme={null} width={CARD_W} still />}
                  actions={
                    <>
                      <IconButton
                        icon={Plus}
                        label="Add to schedule"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAdd(mediaItem(path));
                        }}
                      />
                      <CardMenu
                        label={`Actions for ${fileName(path)}`}
                        entries={[
                          ...(onSetLogo
                            ? [
                                {
                                  label: "Set as logo",
                                  icon: Star,
                                  disabled: settings.logo === path,
                                  onSelect: () => onSetLogo(path),
                                } satisfies MenuEntry,
                              ]
                            : []),
                          {
                            label: "New song theme with it",
                            icon: Palette,
                            onSelect: () => onNewThemeWith("song", path),
                          },
                          {
                            label: "New scripture theme with it",
                            icon: Palette,
                            onSelect: () => onNewThemeWith("scripture", path),
                          },
                          "separator",
                          {
                            label: "Delete",
                            icon: Trash2,
                            danger: true,
                            onSelect: () => onDeleteMedia(path),
                          },
                        ]}
                      />
                    </>
                  }
                  draggable
                  onDragStart={(e) => startDrag(e, { kind: "new", item: mediaItem(path) })}
                  onClick={() => onPreview(mediaItem(path))}
                  onDoubleClick={() => onAdd(mediaItem(path))}
                />
              ))}
              {shownLinks.map((l) => (
                <Card
                  key={l.path}
                  testId="link-item"
                  title={l.title ?? l.site ?? ""}
                  meta={
                    <>
                      <Link2 size={12} aria-hidden /> {l.site}
                    </>
                  }
                  thumb={
                    <SlideView
                      slide={embedSlide(l.url!, l.title ?? "", l.thumbnail)}
                      theme={null}
                      width={CARD_W}
                      still
                    />
                  }
                  actions={
                    <>
                      <IconButton
                        icon={Plus}
                        label="Add to schedule"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAdd(linkItem(l));
                        }}
                      />
                      <CardMenu
                        label={`Actions for ${l.title}`}
                        entries={[
                          {
                            label: "Open in the browser",
                            icon: ExternalLink,
                            onSelect: () => openLink(l.url!),
                          },
                          "separator",
                          {
                            label: "Delete",
                            icon: Trash2,
                            danger: true,
                            onSelect: () => onDeleteLink(l),
                          },
                        ]}
                      />
                    </>
                  }
                  onClick={() => onPreview(linkItem(l))}
                  onDoubleClick={() => onAdd(linkItem(l))}
                />
              ))}
              {shownFiles.map((f) => (
                <Card
                  key={f.path}
                  testId="file-item"
                  title={fileName(f.path)}
                  meta={
                    <>
                      <FileText size={12} aria-hidden /> Document
                    </>
                  }
                  thumb={
                    <div className="file-thumb">
                      <FileText size={28} aria-hidden />
                      <span>{f.path.split(".").pop()!.toUpperCase()}</span>
                    </div>
                  }
                  actions={
                    <CardMenu
                      label={`Actions for ${fileName(f.path)}`}
                      entries={[
                        {
                          label: "Import it again…",
                          icon: Upload,
                          onSelect: () => onImportFile(f.path),
                        },
                        ...(/\.(docx|pdf)$/i.test(f.path)
                          ? [
                              {
                                label: "Slides and verses from it (AI)…",
                                icon: Sparkles,
                                onSelect: () => onAiFromFile(f.path),
                              },
                            ]
                          : []),
                        {
                          label: "Download",
                          icon: FileDown,
                          onSelect: () => onDownloadFile(f.path),
                        },
                        "separator",
                        {
                          label: "Delete",
                          icon: Trash2,
                          danger: true,
                          onSelect: () => onDeleteFile(f.path),
                        },
                      ]}
                    />
                  }
                  onDoubleClick={() => onImportFile(f.path)}
                />
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

// ---- themes

const SAMPLE = {
  label: "",
  lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
  caption: "Amazing Grace - John Newton\nPublic Domain",
};

/** What a slide template looks like on a card: a point, its heading and its text. */
const templatePreview = (t: Theme) =>
  presentationSlides({
    id: t.id,
    title: t.title,
    looping: false,
    slides: [
      templateSlide(
        t,
        "point",
        ["Saved by grace"],
        ["Through faith, and that not of yourselves: it is the gift of God."],
      ),
    ],
  })[0]!;

function Themes({
  themes,
  settings,
  onSetDefaultTheme,
  onApplyTheme,
  onEditTheme,
  onCopyTheme,
  onDeleteTheme,
  onTemplateByAi,
  onEditTemplate,
  onRenameTemplate,
  officeApps,
}: LibraryProps) {
  const templates = themesOf("presentation", themes);
  const edited = (t: Theme) => isBuiltIn(t) && themes.some((x) => x.id === t.id);
  /** Delete, or for a built-in one, back to how it came. */
  const removeEntry = (t: Theme): MenuEntry =>
    isBuiltIn(t)
      ? {
          label: "Reset to original",
          icon: RotateCcw,
          disabled: !edited(t),
          onSelect: () => onDeleteTheme(t),
        }
      : { label: "Delete", icon: Trash2, danger: true, onSelect: () => onDeleteTheme(t) };
  const currentTemplate = templateOf(settings.presentationTemplateId, themes).id;
  return (
    <div className="library-body">
      {(["song", "scripture"] as const).map((kind) => {
        const list = themesOf(kind, themes);
        const current =
          (kind === "song" ? settings.songThemeId : settings.scriptureThemeId) ?? `default-${kind}`;
        return (
          <section key={kind} className="theme-section">
            <header className="section-head">
              <h3 className="eyebrow">{kind === "song" ? "Song themes" : "Scripture themes"}</h3>
              <span className="muted">{list.length}</span>
              <span className="spacer" />
              <button type="button" onClick={() => onEditTheme(kind)}>
                <Plus {...ICON} aria-hidden /> New {kind} theme
              </button>
            </header>
            <ul className="card-grid">
              {list.map((t) => {
                return (
                  <Card
                    key={t.id}
                    testId="theme-card"
                    data-default={t.id === current || undefined}
                    selected={t.id === current}
                    title={t.title}
                    meta={t.id === current ? "Default" : undefined}
                    thumb={<SlideView slide={SAMPLE} theme={t} width={CARD_W} still />}
                    actions={
                      <Menu
                        label="Theme actions"
                        className="card-menu"
                        trigger={<Ellipsis {...ICON} aria-hidden />}
                        align="end"
                        entries={[
                          {
                            label: "Set as default",
                            disabled: t.id === current,
                            onSelect: () => onSetDefaultTheme(t),
                          },
                          { label: "Apply to selected item", onSelect: () => onApplyTheme(t) },
                          "separator",
                          { label: "Edit", onSelect: () => onEditTheme(t) },
                          { label: "Duplicate", onSelect: () => onCopyTheme(t) },
                          "separator",
                          removeEntry(t),
                        ]}
                      />
                    }
                    draggable
                    onDragStart={(e) => startDrag(e, { kind: "theme", id: t.id })}
                    onDoubleClick={() => onEditTheme(t)}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
      <section className="theme-section" aria-label="Slide templates">
        <header className="section-head">
          <h3 className="eyebrow">Slide templates</h3>
          <span className="muted">{templates.length}</span>
          <span className="spacer" />
          <button type="button" onClick={onTemplateByAi}>
            <Sparkles {...ICON} aria-hidden /> Make one with AI…
          </button>
          <button type="button" onClick={() => onEditTemplate("new")}>
            <Plus {...ICON} aria-hidden /> New template
          </button>
        </header>
        <p className="muted section-note">
          The look of slides made from a document, and of new presentations. A template is edited in
          LibreOffice: an example of each kind of slide, styled as the slides should be.
        </p>
        <ul className="card-grid">
          {templates.map((t) => {
            return (
              <Card
                key={t.id}
                testId="template-card"
                selected={t.id === currentTemplate}
                title={t.title}
                meta={
                  t.id === currentTemplate
                    ? "Default"
                    : isBuiltIn(t)
                      ? edited(t)
                        ? "Built in, edited"
                        : "Built in"
                      : undefined
                }
                thumb={<SlideView slide={templatePreview(t)} theme={null} width={CARD_W} still />}
                actions={
                  <Menu
                    label={`Actions for ${t.title}`}
                    className="card-menu"
                    trigger={<Ellipsis {...ICON} aria-hidden />}
                    align="end"
                    entries={[
                      {
                        label: "Set as default",
                        disabled: t.id === currentTemplate,
                        onSelect: () => onSetDefaultTheme(t),
                      },
                      "separator",
                      {
                        label: `Edit in ${officeApps.editor("pptx")}`,
                        onSelect: () => onEditTemplate(t),
                      },
                      { label: "Rename…", onSelect: () => onRenameTemplate(t) },
                      { label: "Duplicate", onSelect: () => onCopyTheme(t) },
                      "separator",
                      removeEntry(t),
                    ]}
                  />
                }
                onDoubleClick={() => onEditTemplate(t)}
              />
            );
          })}
        </ul>
      </section>
      <p className="hint">Drag a theme onto a schedule item to use it for that item only.</p>
    </div>
  );
}
