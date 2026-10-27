import { useMemo, useState } from "react";
import { defaultTheme, parsePassage, type EwBible, type NewScheduleItem, type Presentation, type Song, type Theme } from "@ewport/core";
import type { Settings } from "../store.ts";
import { SlideView } from "../SlideView.tsx";
import { startDrag } from "./drag.ts";
import { BookOpen, Download, FolderInput, Music } from "lucide-react";
import { Empty, ICON } from "./ui.tsx";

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
}

const songItem = (s: Song): NewItem => ({ type: "song", songId: s.id, title: s.title });
const presentationItem = (p: Presentation): NewItem => ({ type: "presentation", presentationId: p.id, title: p.title });
const mediaItem = (path: string): NewItem => ({ type: "media", path, title: path.split("/").pop() ?? path });

export function Library(props: LibraryProps) {
  const [tab, setTab] = useState<Tab>("songs");
  return (
    <section className="panel library">
      <header className="panel-head library-head">
        <nav className="tabs" role="tablist" aria-label="Library">
          {(["songs", "scripture", "presentations", "media", "themes"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>
              {t[0]!.toUpperCase() + t.slice(1)}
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

function Songs({ songs, onPreview, onAdd, onEditSong, onImport, onImportFolder }: LibraryProps) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return songs;
    // titles first, then songs whose lyrics contain the words
    const byTitle = songs.filter((s) => s.title.toLowerCase().includes(q));
    const byWords = songs.filter((s) => !byTitle.includes(s) && s.sections.some((x) => x.lines.some((l) => l.toLowerCase().includes(q))));
    return [...byTitle, ...byWords];
  }, [songs, query]);
  return (
    <>
      <div className="library-toolbar">
        <input className="search" type="search" aria-label="Search songs" placeholder="Search titles and lyrics" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" onClick={() => onEditSong(null)}>New song</button>
      </div>
      <div className="library-body">
      {songs.length > 0 && <table className="list">
        <colgroup><col className="wide" /><col /><col /><col className="row-actions" /></colgroup>
        <thead>
          <tr><th>Title</th><th>Author</th><th>Copyright</th><th /></tr>
        </thead>
        <tbody>
          {shown.map((s) => (
            <tr key={s.id} data-testid="song-row" draggable onDragStart={(e) => startDrag(e, { kind: "new", item: songItem(s) })} onClick={() => onPreview(songItem(s))} onDoubleClick={() => onAdd(songItem(s))}>
              <td data-testid="song-title">{s.title}</td>
              <td>{s.author}</td>
              <td>{s.copyright}</td>
              <td className="row-actions">
                <button onClick={(e) => (e.stopPropagation(), onEditSong(s))}>Edit</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>}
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

function Scripture({ bibles, onPreview, onAdd, onImport }: LibraryProps) {
  const ids = [...bibles.keys()];
  const [bibleId, setBibleId] = useState(ids[0] ?? "");
  const [ref, setRef] = useState("");
  const bible = bibles.get(bibleId) ?? bibles.get(ids[0] ?? "");
  const passage = bible ? parsePassage(ref, bible.books) : undefined;
  const item = (): NewItem | undefined =>
    bible && passage ? { type: "scripture", bibleId: bible.abbrev, passage: ref.trim(), title: `${ref.trim()} (${bible.abbrev})` } : undefined;
  if (!bible)
    return (
      <Empty icon={BookOpen} title="No Bibles yet">
        Import EasyWorship Bibles (.ewb files).
        <span className="empty-actions">
          <button type="button" className="primary" onClick={onImport}><Download {...ICON} aria-hidden /> Import files…</button>
        </span>
      </Empty>
    );
  return (
    <div className="library-body">
      <div className="library-toolbar">
        <select aria-label="Bible" value={bible.abbrev} onChange={(e) => setBibleId(e.target.value)}>
          {ids.map((id) => (
            <option key={id} value={id}>{bibles.get(id)!.name}</option>
          ))}
        </select>
        <input
          className="search"
          placeholder="Reference, e.g. Jn 3:16-18"
          value={ref}
          onChange={(e) => {
            setRef(e.target.value);
            const p = bible && parsePassage(e.target.value, bible.books);
            if (p) onPreview({ type: "scripture", bibleId: bible.abbrev, passage: e.target.value.trim(), title: e.target.value.trim() });
          }}
          onKeyDown={(e) => e.key === "Enter" && item() && onAdd(item()!)}
        />
        <button disabled={!passage} onClick={() => item() && onAdd(item()!)}>Add to schedule</button>
      </div>
      <p className="hint">{passage ? "Enter adds it to the schedule." : ref ? "Not a passage in this Bible." : "Type a reference to preview it."}</p>
      <div className="books">
        {bible.books.map((b) => (
          <button key={b.number} onClick={() => setRef(`${b.name} `)}>{b.name}</button>
        ))}
      </div>
    </div>
  );
}

function Presentations({ presentations, onPreview, onAdd }: LibraryProps) {
  return (
    <div className="library-body">
      <table className="list">
        <thead>
          <tr><th>Title</th><th>Slides</th></tr>
        </thead>
        <tbody>
          {presentations.map((p) => (
            <tr key={p.id} data-testid="presentation-item" draggable onDragStart={(e) => startDrag(e, { kind: "new", item: presentationItem(p) })} onClick={() => onPreview(presentationItem(p))} onDoubleClick={() => onAdd(presentationItem(p))}>
              <td>{p.title}</td>
              <td data-testid="slide-count">{p.slides.length} slides</td>
            </tr>
          ))}
        </tbody>
      </table>
      {presentations.length === 0 && <p className="empty">No presentations yet. They come with an EasyWorship package or profile.</p>}
    </div>
  );
}

function Media({ media, onPreview, onAdd, onSetLogo }: LibraryProps) {
  return (
    <div className="library-body">
      <ul className="media-list">
        {media.map((path) => (
          <li key={path} data-testid="media-item" draggable onDragStart={(e) => startDrag(e, { kind: "new", item: mediaItem(path) })} onClick={() => onPreview(mediaItem(path))} onDoubleClick={() => onAdd(mediaItem(path))}>
            <span>{path}</span>
            <button onClick={(e) => (e.stopPropagation(), onSetLogo(path))}>Set as logo</button>
          </li>
        ))}
      </ul>
      {media.length === 0 && <p className="empty">No media yet.</p>}
    </div>
  );
}

function Themes({ themes, settings, onSetDefaultTheme, onApplyTheme, onEditTheme, onCopyTheme }: LibraryProps) {
  const sample = { label: "", lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"], caption: "Amazing Grace - John Newton\nPublic Domain" };
  const kinds = ["song", "scripture"] as const;
  return (
    <div className="library-body theme-grid">
      {kinds.map((kind) => {
        const list = [defaultTheme(kind), ...themes.filter((t) => t.kind === kind)];
        const current = kind === "song" ? settings.songThemeId : settings.scriptureThemeId;
        return (
          <div key={kind}>
            <h3>
              {kind === "song" ? "Song themes" : "Scripture themes"}
              <button onClick={() => onEditTheme(kind)}>New {kind} theme</button>
            </h3>
            <ul>
              {list.map((t) => (
                <li key={t.id} data-testid="theme-card" data-default={t.id === (current ?? `default-${kind}`) || undefined} draggable title="Drag onto a schedule item to use this theme for it" onDragStart={(e) => startDrag(e, { kind: "theme", id: t.id })} className={t.id === (current ?? `default-${kind}`) ? "selected" : undefined}>
                  <SlideView slide={sample} theme={t} width={160} still />
                  <span>{t.title}</span>
                  <div className="row">
                    <button onClick={() => onSetDefaultTheme(t)}>Set as default</button>
                    <button onClick={() => onApplyTheme(t)}>Apply to selected item</button>
                  </div>
                  <div className="row">
                    {/* the built-in defaults can be copied, not changed */}
                    {!t.id.startsWith("default-") && <button onClick={() => onEditTheme(t)}>Edit</button>}
                    <button onClick={() => onCopyTheme(t)}>Duplicate</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
