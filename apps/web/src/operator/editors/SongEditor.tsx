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
} from "@presenter/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import {
  Button,
  cn,
  Eyebrow,
  ICON,
  IconButton,
  Input,
  Kbd,
  MOD,
  Panel,
  PanelHead,
  PanelTitle,
  Spacer,
  TEXT,
  Textarea,
} from "../../shared/ui/index.ts";
import { FIELD_LABEL, FORM_ERROR } from "../documents/classes.ts";
import { EDITOR, EDITOR_BODY, EDITOR_FOOT } from "./editor.ts";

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

/** A slide's picture (the old `.thumb-frame`), its ring lighter under the pointer. */
const THUMB_FRAME = cn(
  "rounded-[3px] overflow-hidden [box-shadow:0_0_0_1px_var(--border-strong)]",
  "[transition:box-shadow_var(--ease)] group-hover/thumb:[box-shadow:0_0_0_1px_var(--hover-ring)]",
);

/** A field's note after its name (the old `.field em`). */
const NOTE = "not-italic font-normal text-fg-subtle";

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
    <Panel
      as="form"
      className={EDITOR}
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
      <PanelHead className="gap-2.5">
        <Eyebrow>{isNew ? "New song" : "Edit song"}</Eyebrow>
        <PanelTitle>{fields.title || "Untitled"}</PanelTitle>
        <IconButton icon={X} label="Close the editor" onClick={close} />
      </PanelHead>
      <div className={cn(EDITOR_BODY, "grid-cols-[minmax(240px,320px)_minmax(0,1fr)_200px]")}>
        <div className="grid grid-cols-[1fr_1fr] gap-2.5 [align-content:start] overflow-auto">
          {FIELDS.map(([key, label]) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput)
            <label
              key={key}
              className={cn(FIELD_LABEL, "min-w-0", key === "title" && "col-span-full")}
            >
              <span>
                {label}
                {key === "tags" && <em className={NOTE}> · separated by commas</em>}
              </span>
              <Input
                className="w-full min-w-0"
                value={fields[key]}
                autoFocus={key === "title" && isNew}
                onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
              />
            </label>
          ))}
          {/* a field's gap (4px): the old .links-field's (6px) lost to .field, which came later */}
          <div className={cn(FIELD_LABEL, "min-w-0 col-span-full")} role="group" aria-label="Links">
            <span>
              Links <em className={NOTE}>· recordings, rehearsal tracks, chord charts</em>
            </span>
            {links.map((l, i) => (
              <div
                key={i}
                className="grid grid-cols-[96px_minmax(0,1fr)_24px] gap-1.5 items-center"
              >
                <Input
                  className="w-full min-w-0"
                  aria-label={`Link ${i + 1} label`}
                  placeholder="Label"
                  value={l.label}
                  onChange={(e) => setLink(i, { label: e.target.value })}
                />
                <Input
                  className="w-full min-w-0"
                  aria-label={`Link ${i + 1} address`}
                  placeholder="youtube.com/…"
                  value={l.url}
                  onChange={(e) => setLink(i, { url: e.target.value })}
                />
                <IconButton
                  className="w-6 h-6"
                  icon={X}
                  label={`Remove link ${i + 1}`}
                  onClick={() => setLinks(links.filter((_, j) => j !== i))}
                />
              </div>
            ))}
            <Button
              type="button"
              className="self-start h-[26px]"
              onClick={() => setLinks([...links, { label: "", url: "" }])}
            >
              <Plus {...ICON} aria-hidden /> Add link
            </Button>
          </div>
        </div>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={cn(FIELD_LABEL, "min-h-0")}>
          <span>
            Lyrics{" "}
            <em className={NOTE}>
              · a label line (Verse 1, Chorus…), then its lines; a blank line starts the next slide
            </em>
          </span>
          <Textarea
            className="flex-1 min-h-[120px] resize-none [font:14px/1.5_ui-monospace,Menlo,monospace]"
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            spellCheck
            placeholder={"Verse 1\nFirst line\nSecond line\n\nChorus\n…"}
          />
        </label>
        <div className="min-h-0 flex flex-col gap-1.5">
          <Eyebrow>
            {slides.length} {slides.length === 1 ? "slide" : "slides"}
          </Eyebrow>
          <ol className="list-none m-0 flex-1 min-h-0 flex flex-col flex-nowrap gap-2 p-0.5 overflow-auto">
            {slides.map((s, i) => (
              <li key={i} className="group/thumb flex-none w-[176px] cursor-pointer select-none">
                <div className={THUMB_FRAME}>
                  <SlideView slide={s} theme={theme} width={176} still />
                </div>
                <div className="flex justify-between gap-1.5 h-[22px] items-center py-0 px-0.5 text-xs">
                  <span
                    className="text-fg-muted overflow-hidden text-ellipsis whitespace-nowrap"
                    data-testid="slide-label"
                  >
                    {s.label || i + 1}
                  </span>
                  {s.label && (
                    <span className="text-fg-subtle [font-variant-numeric:tabular-nums]">
                      {i + 1}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <footer data-slot="editor-foot" className={EDITOR_FOOT}>
        {!isNew && (
          <Button type="button" variant="danger" onClick={() => onDelete(song)}>
            Delete song
          </Button>
        )}
        <Spacer />
        {!valid && (
          <span className={linkCheck.problem ? FORM_ERROR : TEXT.muted}>
            {linkCheck.problem ? `${linkCheck.problem}.` : "A song needs a title and some lyrics."}
          </span>
        )}
        <Button type="button" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!valid}>
          Save <Kbd>{MOD}S</Kbd>
        </Button>
      </footer>
    </Panel>
  );
}
