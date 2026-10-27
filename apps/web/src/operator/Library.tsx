import { useMemo, useState, type ReactNode } from "react";
import { BookOpen, Download, Ellipsis, Film, FolderInput, ImageIcon, Music, Pencil, Plus, Presentation as PresentationIcon } from "lucide-react";
import {
  defaultTheme, findBook, mediaSlide, parsePassage, presentationSlides,
  type BibleBook, type EwBible, type NewScheduleItem, type Presentation, type Song, type Theme,
} from "@ewport/core";
import type { Settings } from "../store.ts";
import { SlideView } from "../SlideView.tsx";
import { startDrag } from "./drag.ts";
import { Empty, ICON, IconButton, Menu } from "./ui.tsx";

type Tab = "songs" | "scripture" | "presentations" | "media" | "themes";
type NewItem = NewScheduleItem;

export interface LibraryProps {
  songs: Song[];
  bibles: Map<string, EwBible>;
  media: string[];
  themes: Theme[];
  presentations: Presentation[];
  settings: Settings;
  /** Show in Preview. */
  onPreview(item: NewItem): void;
  onAdd(item: NewItem): void;
  onSetDefaultTheme(theme: Theme): void;
  onApplyTheme(theme: Theme): void;
  onSetLogo(path: string): void;
  /** Opens the song editor; null for a new song. */
  onEditSong(song: Song | null): void;
  /** Opens the theme editor on a theme, or on a new one of a kind. */
  onEditTheme(theme: Theme | "song" | "scripture"): void;
  onCopyTheme(theme: Theme): void;
  /** Open the file pickers for EasyWorship files and profile folders. */
  onImport(): void;
  onImportFolder(): void;
  /** Kept mounted but out of sight while an editor has its place, so its tab and search survive. */
  hidden?: boolean;
}

const songItem = (s: Song): NewItem => ({ type: "song", songId: s.id, title: s.title });
const presentationItem = (p: Presentation): NewItem => ({ type: "presentation", presentationId: p.id, title: p.title });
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
    media: props.media.length,
    themes: props.themes.length + 2,
  };
  return (
    <section className="panel library" hidden={props.hidden}>
      <header className="panel-head library-head">
        <nav className="tabs" role="tablist" aria-label="Library">
          {(["songs", "scripture", "presentations", "media", "themes"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>
              {t[0]!.toUpperCase() + t.slice(1)}
              {count[t] > 0 && <span className="tab-count" aria-hidden>{count[t]}</span>}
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
function Card({ testId, thumb, title, meta, badge, actions, selected, ...rest }: {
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
        <span className="card-title" title={title}>{title}</span>
        {meta && <span className="card-meta">{meta}</span>}
      </div>
    </li>
  );
}

// ---- songs

/** The lyric line that matched a search, for showing beside the title. */
function matchingLine(song: Song, q: string) {
  for (const section of song.sections) for (const line of section.lines) if (line.toLowerCase().includes(q)) return line;
  return undefined;
}

function Songs({ songs, onPreview, onAdd, onEditSong, onImport, onImportFolder }: LibraryProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!q) return songs.map((song) => ({ song, line: undefined }));
    // titles first, then songs whose lyrics contain the words
    const byTitle = songs.filter((s) => s.title.toLowerCase().includes(q));
    const byWords = songs.filter((s) => !byTitle.includes(s)).map((song) => ({ song, line: matchingLine(song, q) })).filter((x) => x.line);
    return [...byTitle.map((song) => ({ song, line: undefined })), ...byWords];
  }, [songs, q]);
  return (
    <>
      <div className="library-toolbar">
        <input className="search" type="search" aria-label="Search songs" placeholder="Search titles and lyrics" value={query} onChange={(e) => setQuery(e.target.value)} />
        {songs.length > 0 && <span className="muted count">{q ? `${shown.length} of ${songs.length}` : `${songs.length} songs`}</span>}
        <button type="button" onClick={() => onEditSong(null)}><Plus {...ICON} aria-hidden /> New song</button>
      </div>
      <div className="library-body">
        {songs.length > 0 && (
          <table className="list">
            <colgroup><col className="wide" /><col /><col /><col className="row-actions" /></colgroup>
            <thead>
              <tr><th>Title</th><th>Author</th><th>Copyright</th><th /></tr>
            </thead>
            <tbody>
              {shown.map(({ song: s, line }) => (
                <tr
                  key={s.id}
                  data-testid="song-row"
                  aria-selected={selected === s.id}
                  draggable
                  onDragStart={(e) => startDrag(e, { kind: "new", item: songItem(s) })}
                  onClick={() => (setSelected(s.id), onPreview(songItem(s)))}
                  onDoubleClick={() => onAdd(songItem(s))}
                >
                  <td>
                    <span data-testid="song-title">{s.title}</span>
                    {line && <span className="match"> · {line}</span>}
                  </td>
                  <td>{s.author}</td>
                  <td>{s.copyright}</td>
                  <td className="row-actions">
                    <IconButton icon={Plus} label="Add to schedule" onClick={(e) => (e.stopPropagation(), onAdd(songItem(s)))} />
                    <IconButton icon={Pencil} label="Edit song" onClick={(e) => (e.stopPropagation(), onEditSong(s))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {songs.length === 0 && (
          <Empty icon={Music} title="No songs yet">
            Bring in your EasyWorship songs, themes and media: a package (.ewpck) or a whole profile folder.
            <span className="empty-actions">
              <button type="button" className="primary" onClick={onImport}><Download {...ICON} aria-hidden /> Import files…</button>
              <button type="button" onClick={onImportFolder}><FolderInput {...ICON} aria-hidden /> Import profile folder…</button>
            </span>
          </Empty>
        )}
        {songs.length > 0 && shown.length === 0 && <p className="empty">No song has “{query.trim()}” in its title or words.</p>}
      </div>
    </>
  );
}

// ---- scripture: type a reference, or pick the book, chapter and verses

function Scripture({ bibles, onPreview, onAdd, onImport }: LibraryProps) {
  const ids = [...bibles.keys()];
  const [bibleId, setBibleId] = useState(ids[0] ?? "");
  const [ref, setRef] = useState("");
  const bible = bibles.get(bibleId) ?? bibles.get(ids[0] ?? "");
  if (!bible)
    return (
      <Empty icon={BookOpen} title="No Bibles yet">
        Import EasyWorship Bibles (.ewb files).
        <span className="empty-actions">
          <button type="button" className="primary" onClick={onImport}><Download {...ICON} aria-hidden /> Import files…</button>
        </span>
      </Empty>
    );
  const passage = parsePassage(ref, bible.books);
  const item = (text = ref): NewItem | undefined =>
    parsePassage(text, bible.books) ? { type: "scripture", bibleId: bible.abbrev, passage: text.trim(), title: `${text.trim()} (${bible.abbrev})` } : undefined;
  /** Sets the reference, and previews it when it is a passage. */
  const choose = (text: string) => {
    setRef(text);
    const it = item(text);
    if (it) onPreview({ ...it, title: text.trim() } as NewItem);
  };
  // the book being picked: the passage's, or one typed without a chapter yet
  const book = passage ? bible.books.find((b) => b.number === passage.book) : findBook(ref.replace(/[\d:\-\s]+$/, ""), bible.books);
  const chapter = passage?.from.chapter;
  const inPassage = (v: number) =>
    passage && chapter !== undefined && passage.from.chapter === passage.to.chapter && passage.from.chapter === chapter && v >= passage.from.verse && v <= passage.to.verse;
  const half = Math.min(39, bible.books.length);
  // a chapter or verse number typed that this book doesn't have (a book name alone is still being typed)
  const notFound = Boolean(ref.trim()) && !passage && (!book || /\d/.test(ref.replace(/^\s*\d\s*/, "")));

  return (
    <>
      <div className="library-toolbar">
        <select aria-label="Bible" value={bible.abbrev} onChange={(e) => setBibleId(e.target.value)}>
          {ids.map((id) => (
            <option key={id} value={id}>{bibles.get(id)!.name}</option>
          ))}
        </select>
        <input
          className="search"
          aria-label="Reference"
          placeholder="Reference, e.g. Jn 3:16-18"
          value={ref}
          onChange={(e) => choose(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && item() && onAdd(item()!)}
        />
        <button type="button" className="primary" disabled={!passage} onClick={() => item() && onAdd(item()!)}>
          <Plus {...ICON} aria-hidden /> Add to schedule
        </button>
      </div>
      <p className={`hint ${notFound ? "warn" : ""}`}>
        {passage ? "Enter adds it to the schedule. Shift-click a verse to pick a range." : notFound ? "Not a passage in this Bible." : ref.trim() ? "Pick a chapter." : "Type a reference, or pick a book, chapter and verses."}
      </p>
      <div className="picker">
        <div className="picker-col books-col" role="group" aria-label="Books">
          {[["Old Testament", bible.books.slice(0, half)], ["New Testament", bible.books.slice(half)]].map(([title, list]) =>
            (list as BibleBook[]).length ? (
              <div key={title as string}>
                <h4 className="eyebrow">{title as string}</h4>
                {(list as BibleBook[]).map((b) => (
                  <button key={b.number} type="button" className="pick-row" aria-pressed={book?.number === b.number} onClick={() => choose(`${b.name} `)}>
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
                <button key={i} type="button" aria-pressed={chapter === i + 1} onClick={() => choose(`${book.name} ${i + 1}`)}>{i + 1}</button>
              ))}
            </div>
          )}
        </div>
        <div className="picker-col" role="group" aria-label="Verses">
          <h4 className="eyebrow">{book && chapter ? `${book.name} ${chapter}: verse` : "Verse"}</h4>
          {book && chapter && (
            <div className="numbers">
              {Array.from({ length: book.chapters[chapter - 1] ?? 0 }, (_, i) => i + 1).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={Boolean(inPassage(v)) && Boolean(passage && (passage.from.verse !== 1 || passage.to.verse !== book.chapters[chapter - 1]))}
                  onClick={(e) => {
                    const from = passage?.from.verse;
                    choose(e.shiftKey && from !== undefined && v > from ? `${book.name} ${chapter}:${from}-${v}` : `${book.name} ${chapter}:${v}`);
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ---- presentations

function Presentations({ presentations, onPreview, onAdd }: LibraryProps) {
  if (!presentations.length)
    return (
      <Empty icon={PresentationIcon} title="No presentations yet">
        They come with an EasyWorship package or profile.
      </Empty>
    );
  return (
    <div className="library-body">
      <ul className="card-grid">
        {presentations.map((p) => (
          <Card
            key={p.id}
            testId="presentation-item"
            title={p.title}
            meta={<span data-testid="slide-count">{p.slides.length} {p.slides.length === 1 ? "slide" : "slides"}</span>}
            thumb={<SlideView slide={presentationSlides(p)[0] ?? null} theme={null} width={CARD_W} still />}
            actions={<IconButton icon={Plus} label="Add to schedule" onClick={(e) => (e.stopPropagation(), onAdd(presentationItem(p)))} />}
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

function Media({ media, settings, onPreview, onAdd, onSetLogo }: LibraryProps) {
  const [filter, setFilter] = useState<"all" | "pictures" | "videos">("all");
  const shown = media.filter((m) => filter === "all" || (filter === "videos") === isVideo(m));
  if (!media.length)
    return (
      <Empty icon={ImageIcon} title="No media yet">
        Pictures and videos come with an EasyWorship package or profile.
      </Empty>
    );
  return (
    <>
      <div className="library-toolbar">
        <div className="segmented" role="radiogroup" aria-label="Show">
          {(["all", "pictures", "videos"] as const).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}>
              {f[0]!.toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <span className="muted">Double-click to add to the schedule</span>
      </div>
      <div className="library-body">
        <ul className="card-grid">
          {shown.map((path) => (
            <Card
              key={path}
              testId="media-item"
              title={fileName(path)}
              meta={isVideo(path) ? <><Film size={12} aria-hidden /> Video</> : <><ImageIcon size={12} aria-hidden /> Picture</>}
              badge={settings.logo === path ? "Logo" : undefined}
              thumb={<SlideView slide={mediaSlide(path)} theme={null} width={CARD_W} still />}
              actions={
                <>
                  <IconButton icon={Plus} label="Add to schedule" onClick={(e) => (e.stopPropagation(), onAdd(mediaItem(path)))} />
                  <button type="button" className="chip" disabled={settings.logo === path} onClick={(e) => (e.stopPropagation(), onSetLogo(path))}>Set as logo</button>
                </>
              }
              draggable
              onDragStart={(e) => startDrag(e, { kind: "new", item: mediaItem(path) })}
              onClick={() => onPreview(mediaItem(path))}
              onDoubleClick={() => onAdd(mediaItem(path))}
            />
          ))}
        </ul>
      </div>
    </>
  );
}

// ---- themes

const SAMPLE = { label: "", lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"], caption: "Amazing Grace - John Newton\nPublic Domain" };

function Themes({ themes, settings, onSetDefaultTheme, onApplyTheme, onEditTheme, onCopyTheme }: LibraryProps) {
  return (
    <div className="library-body">
      {(["song", "scripture"] as const).map((kind) => {
        const list = [defaultTheme(kind), ...themes.filter((t) => t.kind === kind)];
        const current = (kind === "song" ? settings.songThemeId : settings.scriptureThemeId) ?? `default-${kind}`;
        return (
          <section key={kind} className="theme-section">
            <header className="section-head">
              <h3 className="eyebrow">{kind === "song" ? "Song themes" : "Scripture themes"}</h3>
              <span className="muted">{list.length}</span>
              <span className="spacer" />
              <button type="button" onClick={() => onEditTheme(kind)}><Plus {...ICON} aria-hidden /> New {kind} theme</button>
            </header>
            <ul className="card-grid">
              {list.map((t) => {
                const builtIn = t.id.startsWith("default-");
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
                          { label: "Set as default", disabled: t.id === current, onSelect: () => onSetDefaultTheme(t) },
                          { label: "Apply to selected item", onSelect: () => onApplyTheme(t) },
                          "separator",
                          // the built-in defaults can be copied, not changed
                          { label: "Edit", disabled: builtIn, onSelect: () => onEditTheme(t) },
                          { label: "Duplicate", onSelect: () => onCopyTheme(t) },
                        ]}
                      />
                    }
                    draggable
                    onDragStart={(e) => startDrag(e, { kind: "theme", id: t.id })}
                    onDoubleClick={() => !builtIn && onEditTheme(t)}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
      <p className="hint">Drag a theme onto a schedule item to use it for that item only.</p>
    </div>
  );
}
