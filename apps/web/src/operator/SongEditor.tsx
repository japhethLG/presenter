import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { sectionsToText, songSlides, textToSections, type Song, type Theme } from "@ewport/core";
import { SlideView } from "../SlideView.tsx";
import { IconButton, Kbd, MOD } from "./ui.tsx";

export function newSong(): Song {
  return { id: `song-${crypto.randomUUID()}`, title: "", author: "", copyright: "", administrator: "", ccli: "", tags: "", sections: [] };
}

interface Props {
  song: Song;
  isNew: boolean;
  theme: Theme;
  onSave(song: Song): void;
  onDelete(song: Song): void;
  onClose(): void;
}

const FIELDS = [
  ["title", "Title"],
  ["author", "Author"],
  ["copyright", "Copyright"],
  ["administrator", "Administrator"],
  ["ccli", "CCLI number"],
  ["tags", "Tags"],
] as const;

/**
 * Edits a song's details and lyrics; the slides it will make are previewed as
 * you type. It takes the library's place, so Live stays in view, and the live
 * shortcuts keep working whenever the focus is not in a field.
 */
export function SongEditor({ song, isNew, theme, onSave, onDelete, onClose }: Props) {
  const initial = useMemo(() => ({ fields: Object.fromEntries(FIELDS.map(([k]) => [k, song[k]])) as Record<(typeof FIELDS)[number][0], string>, lyrics: sectionsToText(song.sections) }), [song]);
  const [fields, setFields] = useState(initial.fields);
  const [lyrics, setLyrics] = useState(initial.lyrics);
  const edited: Song = useMemo(() => ({ ...song, ...fields, sections: textToSections(lyrics), edited: true }), [song, fields, lyrics]);
  const slides = useMemo(() => songSlides(edited), [edited]);
  const valid = fields.title.trim() !== "" && edited.sections.length > 0;
  const dirty = lyrics !== initial.lyrics || FIELDS.some(([k]) => fields[k] !== initial.fields[k]);
  const close = () => (!dirty || confirm("Discard the changes to this song?")) && onClose();

  return (
    <form
      className="panel editor song-editor"
      aria-label="Song editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave({ ...edited, title: edited.title.trim() });
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
        if (e.key === "s" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), e.currentTarget.requestSubmit());
      }}
    >
      <header className="panel-head">
        <span className="eyebrow">{isNew ? "New song" : "Edit song"}</span>
        <span className="panel-title">{fields.title || "Untitled"}</span>
        <IconButton icon={X} label="Close the editor" onClick={close} />
      </header>
      <div className="editor-body song-editor-body">
        <div className="song-fields">
          {FIELDS.map(([key, label]) => (
            <label key={key} className={`field ${key === "title" ? "full" : ""}`}>
              <span>{label}{key === "tags" && <em> · separated by commas</em>}</span>
              <input value={fields[key]} autoFocus={key === "title" && isNew} onChange={(e) => setFields({ ...fields, [key]: e.target.value })} />
            </label>
          ))}
        </div>
        <label className="field lyrics">
          <span>Lyrics <em>· a label line (Verse 1, Chorus…), then its lines; a blank line starts the next slide</em></span>
          <textarea value={lyrics} onChange={(e) => setLyrics(e.target.value)} spellCheck placeholder={"Verse 1\nFirst line\nSecond line\n\nChorus\n…"} />
        </label>
        <div className="editor-slides">
          <span className="eyebrow">{slides.length} {slides.length === 1 ? "slide" : "slides"}</span>
          <ol className="thumbs editor-thumbs">
            {slides.map((s, i) => (
              <li key={i} className="thumb">
                <div className="thumb-frame"><SlideView slide={s} theme={theme} width={176} still /></div>
                <div className="thumb-meta">
                  <span className="thumb-label" data-testid="slide-label">{s.label || i + 1}</span>
                  {s.label && <span className="thumb-num">{i + 1}</span>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <footer className="editor-foot">
        {!isNew && (
          <button type="button" className="danger" onClick={() => confirm(`Delete "${song.title}"?`) && onDelete(song)}>
            Delete song
          </button>
        )}
        <span className="spacer" />
        {!valid && <span className="muted">A song needs a title and some lyrics.</span>}
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="primary" disabled={!valid}>Save <Kbd>{MOD}S</Kbd></button>
      </footer>
    </form>
  );
}
