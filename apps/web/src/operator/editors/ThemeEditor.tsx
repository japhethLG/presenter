import { useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  clampRect,
  defaultTheme,
  isBuiltIn,
  presetOf,
  TEXT_PRESETS,
  type Fill,
  type SlideContent,
  type TextBox,
  type Theme,
} from "@presenter/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { MediaPicker } from "../documents/MediaPicker.tsx";
import {
  Button,
  Checkbox,
  cn,
  ColorInput,
  Eyebrow,
  IconButton,
  Input,
  Kbd,
  MOD,
  Panel,
  PanelHead,
  PanelTitle,
  Select,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import { CHECK, FIELD_LABEL, SMALL_INPUT } from "../documents/classes.ts";
import { EDITOR, EDITOR_BODY, EDITOR_FOOT } from "./editor.ts";

interface Props {
  theme: Theme;
  isNew: boolean;
  /** Library media paths (Images/…, Videos/…) for picture and video backgrounds. */
  media: string[];
  /** Adds pictures and videos to the library; resolves to their paths. */
  onUpload(files: File[]): Promise<string[]>;
  onSave(theme: Theme): void;
  onDelete(theme: Theme): void;
  onClose(): void;
}

const FONTS = [
  "",
  "Arial",
  "Verdana",
  "Georgia",
  "Times New Roman",
  "Helvetica",
  "Trebuchet MS",
  "Gill Sans",
  "Impact",
];

const SAMPLES: Record<string, SlideContent> = {
  song: {
    label: "",
    lines: [
      "Amazing grace, how sweet the sound",
      "That saved a wretch like me",
      "I once was lost, but now am found",
      "Was blind, but now I see",
    ],
    caption: "Amazing Grace - John Newton\nPublic Domain",
  },
  scripture: {
    label: "",
    lines: [
      "16 For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
    ],
    caption: "John 3:16 (KJV)",
  },
};

type BackgroundKind = "none" | Fill["kind"];

/** Controls side by side (the old `.row`), wrapping in the editor's narrow column. */
const ROW = "flex gap-2 items-center flex-wrap";
/** A group of controls under its name. */
const FIELDSET = "border border-line rounded-md pt-2 px-3 pb-3 m-0 flex flex-col gap-2.5";
const LEGEND = "text-fg-muted text-sm font-semibold py-0 px-1";

/** Hex colour for <input type=color> from any CSS colour we store. */
const hex = (c: string | undefined, fallback: string) =>
  c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;

/** A percentage field over a 0–1 fraction. */
function Percent({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange(v: number): void;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput)
    <label className={FIELD_LABEL}>
      <span>{label}</span>
      <Input
        className={SMALL_INPUT}
        type="number"
        min={0}
        max={100}
        step="any"
        value={Math.round(value * 1000) / 10}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />
    </label>
  );
}

function TextControls({
  box,
  onChange,
  withPosition,
  name = withPosition ? "Text" : "Credit",
}: {
  box: TextBox;
  onChange(b: TextBox): void;
  withPosition: boolean;
  name?: string;
}) {
  const set = (patch: Partial<TextBox>) => onChange({ ...box, ...patch });
  const setRect = (patch: Partial<TextBox["rect"]>) =>
    set({ rect: clampRect({ ...box.rect, ...patch }) });
  const preset = presetOf(box.rect) ?? "custom";
  return (
    <>
      {withPosition && (
        <>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
          <label className={FIELD_LABEL}>
            <span>Position</span>
            <Select
              aria-label={`${name} position`}
              value={preset}
              onChange={(e) =>
                e.target.value !== "custom" &&
                set({ rect: { ...TEXT_PRESETS[e.target.value]!.rect } })
              }
            >
              {Object.entries(TEXT_PRESETS).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.title}
                </option>
              ))}
              <option value="custom">Custom</option>
            </Select>
          </label>
          <div className={ROW}>
            <Percent label="Left %" value={box.rect.x} onChange={(x) => setRect({ x })} />
            <Percent label="Top %" value={box.rect.y} onChange={(y) => setRect({ y })} />
            <Percent
              label="Width %"
              value={box.rect.width}
              onChange={(width) => setRect({ width })}
            />
            <Percent
              label="Height %"
              value={box.rect.height}
              onChange={(height) => setRect({ height })}
            />
          </div>
        </>
      )}
      <div className={ROW}>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={FIELD_LABEL}>
          <span>Align</span>
          <Select
            aria-label={`${name} align`}
            value={box.align}
            onChange={(e) => set({ align: e.target.value as TextBox["align"] })}
          >
            <option value="left">Left</option>
            <option value="center">Centre</option>
            <option value="right">Right</option>
          </Select>
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={FIELD_LABEL}>
          <span>Font</span>
          <Select
            aria-label={`${name} font`}
            value={box.font ?? ""}
            onChange={(e) => set({ font: e.target.value || undefined })}
          >
            {[...FONTS, ...(box.font && !FONTS.includes(box.font) ? [box.font] : [])].map((f) => (
              <option key={f} value={f}>
                {f || "Default (Tahoma)"}
              </option>
            ))}
          </Select>
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={FIELD_LABEL}>
          <span>Colour</span>
          {/* a short field's width (76px) won over a colour well's (40px) */}
          <ColorInput
            className={SMALL_INPUT}
            aria-label={`${name} colour`}
            value={hex(box.color, "#ffffff")}
            onChange={(e) => set({ color: e.target.value })}
          />
        </label>
      </div>
      <div className={ROW}>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={FIELD_LABEL}>
          <span>Size</span>
          <Input
            className={SMALL_INPUT}
            aria-label={`${name} size`}
            type="number"
            min={8}
            step={2}
            placeholder="default"
            value={box.fontSize ?? ""}
            onChange={(e) => set({ fontSize: e.target.value ? Number(e.target.value) : null })}
          />
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={CHECK}>
          <Checkbox checked={box.autoFit} onChange={(e) => set({ autoFit: e.target.checked })} />{" "}
          Shrink to fit
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={CHECK}>
          <Checkbox checked={box.outline} onChange={(e) => set({ outline: e.target.checked })} />{" "}
          Outline
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={CHECK}>
          <Checkbox checked={box.shadow} onChange={(e) => set({ shadow: e.target.checked })} />{" "}
          Shadow
        </label>
      </div>
    </>
  );
}

type MediaFill = Extract<Fill, { kind: "image" | "video" }>;

/** A picture or video background: the file, and for a video whether it loops. */
function BackgroundFile({
  fill,
  media,
  onChange,
  onUpload,
}: {
  fill: MediaFill;
  media: string[];
  onChange(fill: MediaFill): void;
  onUpload(files: File[]): Promise<string[]>;
}) {
  return (
    <>
      <MediaPicker
        kind={fill.kind}
        value={fill.file}
        media={media}
        label={`a background ${fill.kind === "image" ? "picture" : "video"}`}
        onUpload={onUpload}
        onChange={(file) => onChange({ ...fill, file })}
      />
      {fill.kind === "video" && (
        // biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput)
        <label className={CHECK}>
          <Checkbox
            checked={fill.loop}
            onChange={(e) => onChange({ ...fill, loop: e.target.checked })}
          />{" "}
          Loop the video
        </label>
      )}
    </>
  );
}

/** The preview's width: as large as its column allows, at 16:9. */
function usePreviewWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setWidth(Math.floor(Math.min(el.clientWidth, ((el.clientHeight - 24) * 16) / 9, 720))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Edits a song or scripture theme: background, the text box and the credit
 * strip, with a live preview. Like the song editor, it takes the library's
 * place. Slide templates are edited in LibreOffice (useDecks editTemplate).
 */
export function ThemeEditor({ theme, isNew, media, onUpload, onSave, onDelete, onClose }: Props) {
  const [draft, setDraft] = useState<Theme>(theme);
  const [previewRef, previewWidth] = usePreviewWidth();
  const dirty = draft !== theme;
  const close = () => (!dirty || confirm("Discard the changes to this theme?")) && onClose();
  const update = (patch: Partial<Theme>) => setDraft((t) => ({ ...t, ...patch, edited: true }));
  const bg = draft.background;
  const bgKind: BackgroundKind = bg?.kind ?? "none";
  // a picture or video background needs its file before the theme can be saved
  const unchosen = (bg?.kind === "image" || bg?.kind === "video") && !bg.file;

  const setBackgroundKind = (kind: BackgroundKind) => {
    const next: Record<BackgroundKind, Fill | null> = {
      none: null,
      color: { kind: "color", color: bg?.kind === "color" ? bg.color : "#1b2a4a" },
      gradient:
        bg?.kind === "gradient"
          ? bg
          : {
              kind: "gradient",
              angle: 135,
              stops: [
                { color: "#1b2a4a", at: 0 },
                { color: "#000000", at: 1 },
              ],
            },
      // none chosen yet: the picker opens on the library's
      image: { kind: "image", file: bg?.kind === "image" ? bg.file : "" },
      video: { kind: "video", file: bg?.kind === "video" ? bg.file : "", loop: true },
    };
    update({ background: next[kind] });
  };

  const fallback = defaultTheme(draft.kind);
  return (
    <Panel
      as="form"
      className={EDITOR}
      aria-label="Theme editor"
      // its fields are checked here, not by the browser: an imported box at 6.9% must not block Save
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.title.trim() && !unchosen)
          onSave({ ...draft, title: draft.title.trim(), edited: true });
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
        <Eyebrow>{isNew ? `New ${draft.kind} theme` : `Edit ${draft.kind} theme`}</Eyebrow>
        <PanelTitle>{draft.title || "Untitled"}</PanelTitle>
        <IconButton icon={X} label="Close the editor" onClick={close} />
      </PanelHead>
      <div className={cn(EDITOR_BODY, "grid-cols-[minmax(0,1.4fr)_minmax(300px,1fr)]")}>
        <div
          data-slot="theme-preview"
          className="min-w-0 min-h-0 flex items-start justify-center [&_[data-slot=stage-frame]]:[box-shadow:0_0_0_1px_var(--border-strong)]"
          ref={previewRef}
        >
          {previewWidth > 0 && (
            <SlideView
              slide={SAMPLES[draft.kind] ?? SAMPLES.song!}
              theme={draft}
              width={previewWidth}
            />
          )}
        </div>
        <div className="flex flex-col gap-3 min-w-0 min-h-0 overflow-auto pr-1">
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
          <label className={FIELD_LABEL}>
            <span>Name</span>
            <Input
              aria-label="Theme name"
              value={draft.title}
              autoFocus={isNew}
              onChange={(e) => update({ title: e.target.value })}
            />
          </label>

          <fieldset className={FIELDSET}>
            <legend className={LEGEND}>Background</legend>
            <div className={ROW}>
              <Select
                aria-label="Background"
                value={bgKind}
                onChange={(e) => setBackgroundKind(e.target.value as BackgroundKind)}
              >
                <option value="none">None (transparent)</option>
                <option value="color">Colour</option>
                <option value="gradient">Gradient</option>
                <option value="image">Picture</option>
                <option value="video">Video</option>
              </Select>
              {bg?.kind === "color" && (
                <ColorInput
                  aria-label="Background colour"
                  value={hex(bg.color, "#000000")}
                  onChange={(e) => update({ background: { kind: "color", color: e.target.value } })}
                />
              )}
              {bg?.kind === "gradient" && (
                <>
                  <ColorInput
                    aria-label="Gradient from"
                    value={hex(bg.stops[0]?.color, "#000000")}
                    onChange={(e) =>
                      update({
                        background: {
                          ...bg,
                          stops: [
                            { color: e.target.value, at: 0 },
                            { color: bg.stops.at(-1)?.color ?? "#000000", at: 1 },
                          ],
                        },
                      })
                    }
                  />
                  <ColorInput
                    aria-label="Gradient to"
                    value={hex(bg.stops.at(-1)?.color, "#000000")}
                    onChange={(e) =>
                      update({
                        background: {
                          ...bg,
                          stops: [
                            { color: bg.stops[0]?.color ?? "#000000", at: 0 },
                            { color: e.target.value, at: 1 },
                          ],
                        },
                      })
                    }
                  />
                  {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
                  <label className={FIELD_LABEL}>
                    <span>Angle</span>
                    <Input
                      className={SMALL_INPUT}
                      aria-label="Gradient angle"
                      type="number"
                      step={15}
                      value={bg.angle}
                      onChange={(e) =>
                        update({ background: { ...bg, angle: Number(e.target.value) } })
                      }
                    />
                  </label>
                </>
              )}
            </div>
            {(bg?.kind === "image" || bg?.kind === "video") && (
              <BackgroundFile
                key={bg.kind}
                fill={bg}
                media={media}
                onUpload={onUpload}
                onChange={(background) => update({ background })}
              />
            )}
          </fieldset>

          <fieldset className={FIELDSET}>
            <legend className={LEGEND}>
              {draft.kind === "scripture" ? "Verse text" : "Lyrics"}
            </legend>
            <TextControls
              box={draft.text ?? fallback.text!}
              withPosition
              onChange={(text) => update({ text })}
            />
          </fieldset>

          {draft.kind === "song" && (
            <fieldset className={FIELDSET}>
              <legend className={LEGEND}>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
                <label className={CHECK}>
                  <Checkbox
                    aria-label="Show credit"
                    checked={Boolean(draft.caption)}
                    onChange={(e) =>
                      update({ caption: e.target.checked ? fallback.caption : null })
                    }
                  />{" "}
                  Credit (title, author, copyright)
                </label>
              </legend>
              {draft.caption && (
                <TextControls
                  box={draft.caption}
                  withPosition={false}
                  onChange={(caption) => update({ caption })}
                />
              )}
            </fieldset>
          )}
        </div>
      </div>
      <footer data-slot="editor-foot" className={EDITOR_FOOT}>
        {!isNew && !isBuiltIn(theme) && (
          <Button
            type="button"
            variant="danger"
            onClick={() => confirm(`Delete the theme "${theme.title}"?`) && onDelete(theme)}
          >
            Delete theme
          </Button>
        )}
        <Spacer />
        <Button type="button" onClick={close}>
          Cancel
        </Button>
        {unchosen && (
          <span className={TEXT.muted}>
            Choose the background {bg?.kind === "video" ? "video" : "picture"} first.
          </span>
        )}
        <Button type="submit" variant="primary" disabled={!draft.title.trim() || unchosen}>
          Save <Kbd>{MOD}S</Kbd>
        </Button>
      </footer>
    </Panel>
  );
}
