import { useMemo, useState } from "react";
import { sectionsToText, songSlides, textToSections, type Song, type Theme } from "@ewport/core";
import { SlideView } from "../SlideView.tsx";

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

/** Edits a song's details and lyrics; the slides it will make are previewed as you type. */
export function SongEditor({ song, isNew, theme, onSave, onDelete, onClose }: Props) {
  const [fields, setFields] = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, song[k]])) as Record<(typeof FIELDS)[number][0], string>);
  const [lyrics, setLyrics] = useState(() => sectionsToText(song.sections));
  const edited: Song = useMemo(() => ({ ...song, ...fields, sections: textToSections(lyrics), edited: true }), [song, fields, lyrics]);
  const slides = useMemo(() => songSlides(edited), [edited]);
  const valid = fields.title.trim() !== "" && edited.sections.length > 0;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="modal song-editor"
        aria-label="Song editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave({ ...edited, title: edited.title.trim() });
        }}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <header>
          <h2>{isNew ? "New song" : `Edit · ${song.title}`}</h2>
        </header>
        <div className="song-editor-body">
          <div className="song-fields">
            {FIELDS.map(([key, label]) => (
              <label key={key}>
                <span>{label}</span>
                <input value={fields[key]} autoFocus={key === "title"} onChange={(e) => setFields({ ...fields, [key]: e.target.value })} />
              </label>
            ))}
            <label className="lyrics">
              <span>Lyrics: a label line (Verse 1, Chorus…), then its lines; a blank line starts the next slide.</span>
              <textarea value={lyrics} onChange={(e) => setLyrics(e.target.value)} spellCheck placeholder={"Verse 1\nFirst line\nSecond line\n\nChorus\n…"} />
            </label>
          </div>
          <ol className="thumbs editor-thumbs">
            {slides.map((s, i) => (
              <li key={i}>
                <SlideView slide={s} theme={theme} width={200} still />
                <span className="thumb-label" data-testid="slide-label">{s.label || i + 1}</span>
              </li>
            ))}
          </ol>
        </div>
        <footer>
          {!isNew && (
            <button type="button" className="danger" onClick={() => confirm(`Delete "${song.title}"?`) && onDelete(song)}>
              Delete song
            </button>
          )}
          <span className="spacer" />
          <span className="hint">{valid ? `${slides.length} slides` : "A song needs a title and some lyrics."}</span>
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!valid}>Save</button>
        </footer>
      </form>
    </div>
  );
}
