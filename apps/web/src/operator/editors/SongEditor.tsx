import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  cleanLinks,
  sectionsToText,
  songSlides,
  textToSections,
  type Song,
  type SongLink,
  type Theme,
} from "@ewport/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { ICON, IconButton, Kbd, MOD } from "../../shared/ui/index.ts";

export function newSong(): Song {
  return {
    id: `song-${crypto.randomUUID()}`,
    title: "",
    author: "",
    copyright: "",
    administrator: "",
    ccli: "",
    tags: "",
    sections: [],
  };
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
  ["tags", "Tags"],
] as const;

/**
 * Edits a song's details and lyrics; the slides it will make are previewed as
 * you type. It takes the library's place, so Live stays in view, and the live
 * shortcuts keep working whenever the focus is not in a field.
 */
export function SongEditor({ song, isNew, theme, onSave, onDelete, onClose }: Props) {
  const initial = useMemo(
    () => ({
      fields: Object.fromEntries(FIELDS.map(([k]) => [k, song[k]])) as Record<
        (typeof FIELDS)[number][0],
        string
      >,
      lyrics: sectionsToText(song.sections),
    }),
    [song],
  );
  const [fields, setFields] = useState(initial.fields);
  const [lyrics, setLyrics] = useState(initial.lyrics);
  const [links, setLinks] = useState<SongLink[]>(() => song.links ?? []);
  const linkCheck = useMemo(() => cleanLinks(links), [links]);
  const edited: Song = useMemo(
    () => ({
      ...song,
      ...fields,
      sections: textToSections(lyrics),
      links: linkCheck.links,
      edited: true,
    }),
    [song, fields, lyrics, linkCheck],
  );
  const slides = useMemo(() => songSlides(edited), [edited]);
  const valid = fields.title.trim() !== "" && edited.sections.length > 0 && !linkCheck.problem;
  const dirty =
    lyrics !== initial.lyrics ||
    FIELDS.some(([k]) => fields[k] !== initial.fields[k]) ||
    JSON.stringify(links) !== JSON.stringify(song.links ?? []);
  const setLink = (i: number, patch: Partial<SongLink>) =>
    setLinks(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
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
        if (e.key === "s" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          e.currentTarget.requestSubmit();
        }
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
              <span>
                {label}
                {key === "tags" && <em> · separated by commas</em>}
              </span>
              <input
                value={fields[key]}
                autoFocus={key === "title" && isNew}
                onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
              />
            </label>
          ))}
          <div className="field full links-field" role="group" aria-label="Links">
            <span>
              Links <em>· recordings, rehearsal tracks, chord charts</em>
            </span>
            {links.map((l, i) => (
              <div key={i} className="link-row">
                <input
                  aria-label={`Link ${i + 1} label`}
                  placeholder="Label"
                  value={l.label}
                  onChange={(e) => setLink(i, { label: e.target.value })}
                />
                <input
                  aria-label={`Link ${i + 1} address`}
                  placeholder="youtube.com/…"
                  value={l.url}
                  onChange={(e) => setLink(i, { url: e.target.value })}
                />
                <IconButton
                  icon={X}
                  label={`Remove link ${i + 1}`}
                  onClick={() => setLinks(links.filter((_, j) => j !== i))}
                />
              </div>
            ))}
            <button
              type="button"
              className="link-add"
              onClick={() => setLinks([...links, { label: "", url: "" }])}
            >
              <Plus {...ICON} aria-hidden /> Add link
            </button>
          </div>
        </div>
        <label className="field lyrics">
          <span>
            Lyrics{" "}
            <em>
              · a label line (Verse 1, Chorus…), then its lines; a blank line starts the next slide
            </em>
          </span>
          <textarea
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            spellCheck
            placeholder={"Verse 1\nFirst line\nSecond line\n\nChorus\n…"}
          />
        </label>
        <div className="editor-slides">
          <span className="eyebrow">
            {slides.length} {slides.length === 1 ? "slide" : "slides"}
          </span>
          <ol className="thumbs editor-thumbs">
            {slides.map((s, i) => (
              <li key={i} className="thumb">
                <div className="thumb-frame">
                  <SlideView slide={s} theme={theme} width={176} still />
                </div>
                <div className="thumb-meta">
                  <span className="thumb-label" data-testid="slide-label">
                    {s.label || i + 1}
                  </span>
                  {s.label && <span className="thumb-num">{i + 1}</span>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <footer className="editor-foot">
        {!isNew && (
          <button type="button" className="danger" onClick={() => onDelete(song)}>
            Delete song
          </button>
        )}
        <span className="spacer" />
        {!valid && (
          <span className={linkCheck.problem ? "form-error" : "muted"}>
            {linkCheck.problem ? `${linkCheck.problem}.` : "A song needs a title and some lyrics."}
          </span>
        )}
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={!valid}>
          Save <Kbd>{MOD}S</Kbd>
        </button>
      </footer>
    </form>
  );
}
