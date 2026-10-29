import { useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  clampRect, defaultTheme, isBuiltIn, lookOfTemplate, presentationSlides, presetOf, readableLook, TEMPLATE_DESIGNS, TEMPLATE_FONTS, templateOfLook, templateSlide, TEXT_PRESETS,
  type Fill, type SlideContent, type TemplateDesign, type TemplateLook, type TextBox, type Theme,
} from "@ewport/core";
import { SlideView } from "../SlideView.tsx";
import { MediaPicker } from "./MediaPicker.tsx";
import { IconButton, Kbd, MOD } from "./ui.tsx";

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

const FONTS = ["", "Arial", "Verdana", "Georgia", "Times New Roman", "Helvetica", "Trebuchet MS", "Gill Sans", "Impact"];

const SAMPLES: Record<string, SlideContent> = {
  song: { label: "", lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me", "I once was lost, but now am found", "Was blind, but now I see"], caption: "Amazing Grace - John Newton\nPublic Domain" },
  scripture: { label: "", lines: ["16 For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life."], caption: "John 3:16 (KJV)" },
};

type BackgroundKind = "none" | Fill["kind"];

/** A slide template on every kind of slide, with a sermon's words (Decision-Making's). */
export function templateSamples(t: Theme): SlideContent[] {
  const section = "I. Never make a decision based solely on circumstantial evidence (v.3-13).";
  return presentationSlides({
    id: t.id,
    title: t.title,
    looping: false,
    slides: [
      templateSlide(t, "title", ["Decision-Making"], ["Joshua 9:3-27"]),
      templateSlide(t, "section", [section], []),
      templateSlide(t, "point", ["A. Circumstantial evidence is often tainted."], ["(1) In Joshua’s case, unsaved people deceived them (v.7). They should have asked more questions.", "(2) (Proverbs 18:13) \"He that answereth a matter before he heareth it, it is folly and shame unto him.\""], section),
      templateSlide(t, "text", [], ["God has a plan for our church and for every one of our lives that He wants us to follow. Following that plan will involve many decisions."]),
      templateSlide(t, "quote", [], ["“Circumstantial evidence refers to indirect evidence that suggests a fact is true but does not directly prove it.”"], section),
      templateSlide(t, "closing", ["Conclusion:"], []),
    ],
  });
}

const BLACK: Fill = { kind: "color", color: "#000000" };

/** Hex colour for <input type=color> from any CSS colour we store. */
const hex = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);

/** A percentage field over a 0–1 fraction. */
function Percent({ label, value, onChange }: { label: string; value: number; onChange(v: number): void }) {
  return (
    <label className="field small">
      <span>{label}</span>
      <input type="number" min={0} max={100} step="any" value={Math.round(value * 1000) / 10} onChange={(e) => onChange(Number(e.target.value) / 100)} />
    </label>
  );
}

function TextControls({ box, onChange, withPosition, name = withPosition ? "Text" : "Credit" }: { box: TextBox; onChange(b: TextBox): void; withPosition: boolean; name?: string }) {
  const set = (patch: Partial<TextBox>) => onChange({ ...box, ...patch });
  const setRect = (patch: Partial<TextBox["rect"]>) => set({ rect: clampRect({ ...box.rect, ...patch }) });
  const preset = presetOf(box.rect) ?? "custom";
  return (
    <>
      {withPosition && (
        <>
          <label className="field">
            <span>Position</span>
            <select aria-label={`${name} position`} value={preset} onChange={(e) => e.target.value !== "custom" && set({ rect: { ...TEXT_PRESETS[e.target.value]!.rect } })}>
              {Object.entries(TEXT_PRESETS).map(([k, p]) => (
                <option key={k} value={k}>{p.title}</option>
              ))}
              <option value="custom">Custom</option>
            </select>
          </label>
          <div className="row">
            <Percent label="Left %" value={box.rect.x} onChange={(x) => setRect({ x })} />
            <Percent label="Top %" value={box.rect.y} onChange={(y) => setRect({ y })} />
            <Percent label="Width %" value={box.rect.width} onChange={(width) => setRect({ width })} />
            <Percent label="Height %" value={box.rect.height} onChange={(height) => setRect({ height })} />
          </div>
        </>
      )}
      <div className="row">
        <label className="field">
          <span>Align</span>
          <select aria-label={`${name} align`} value={box.align} onChange={(e) => set({ align: e.target.value as TextBox["align"] })}>
            <option value="left">Left</option>
            <option value="center">Centre</option>
            <option value="right">Right</option>
          </select>
        </label>
        <label className="field">
          <span>Font</span>
          <select aria-label={`${name} font`} value={box.font ?? ""} onChange={(e) => set({ font: e.target.value || undefined })}>
            {[...FONTS, ...(box.font && !FONTS.includes(box.font) ? [box.font] : [])].map((f) => (
              <option key={f} value={f}>{f || "Default (Tahoma)"}</option>
            ))}
          </select>
        </label>
        <label className="field small">
          <span>Colour</span>
          <input aria-label={`${name} colour`} type="color" value={hex(box.color, "#ffffff")} onChange={(e) => set({ color: e.target.value })} />
        </label>
      </div>
      <div className="row">
        <label className="field small">
          <span>Size</span>
          <input
            aria-label={`${name} size`}
            type="number"
            min={8}
            step={2}
            placeholder="default"
            value={box.fontSize ?? ""}
            onChange={(e) => set({ fontSize: e.target.value ? Number(e.target.value) : null })}
          />
        </label>
        <label className="check"><input type="checkbox" checked={box.autoFit} onChange={(e) => set({ autoFit: e.target.checked })} /> Shrink to fit</label>
        <label className="check"><input type="checkbox" checked={box.outline} onChange={(e) => set({ outline: e.target.checked })} /> Outline</label>
        <label className="check"><input type="checkbox" checked={box.shadow} onChange={(e) => set({ shadow: e.target.checked })} /> Shadow</label>
      </div>
    </>
  );
}

type MediaFill = Extract<Fill, { kind: "image" | "video" }>;

/** A picture or video background: the file, and for a video whether it loops. */
function BackgroundFile({ fill, media, onChange, onUpload }: { fill: MediaFill; media: string[]; onChange(fill: MediaFill): void; onUpload(files: File[]): Promise<string[]> }) {
  return (
    <>
      <MediaPicker kind={fill.kind} value={fill.file} media={media} label={`a background ${fill.kind === "image" ? "picture" : "video"}`} onUpload={onUpload} onChange={(file) => onChange({ ...fill, file })} />
      {fill.kind === "video" && (
        <label className="check"><input type="checkbox" checked={fill.loop} onChange={(e) => onChange({ ...fill, loop: e.target.checked })} /> Loop the video</label>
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
    const ro = new ResizeObserver(() => setWidth(Math.floor(Math.min(el.clientWidth, ((el.clientHeight - 24) * 16) / 9, 720))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Edits a song or scripture theme: background, the text box and the credit
 * strip, with a live preview. Like the song editor, it takes the library's place.
 */
export function ThemeEditor({ theme, isNew, media, onUpload, onSave, onDelete, onClose }: Props) {
  const [draft, setDraft] = useState<Theme>(theme);
  const [previewRef, previewWidth] = usePreviewWidth();
  const dirty = draft !== theme;
  const close = () => (!dirty || confirm("Discard the changes to this theme?")) && onClose();
  const update = (patch: Partial<Theme>) =>
    setDraft((t) =>
      // a slide template's background is its look's
      t.kind === "presentation" && "background" in patch
        ? { ...templateOfLook(t.id, patch.title ?? t.title, { ...lookOfTemplate(t), background: patch.background ?? BLACK }), edited: true }
        : { ...t, ...patch, edited: true },
    );
  const setLook = (patch: Partial<TemplateLook>) => setDraft((t) => ({ ...templateOfLook(t.id, t.title, { ...lookOfTemplate(t), ...patch }), edited: true }));
  const bg = draft.background;
  const bgKind: BackgroundKind = bg?.kind ?? "none";
  // a picture or video background needs its file before the theme can be saved
  const unchosen = (bg?.kind === "image" || bg?.kind === "video") && !bg.file;

  const setBackgroundKind = (kind: BackgroundKind) => {
    const next: Record<BackgroundKind, Fill | null> = {
      none: null,
      color: { kind: "color", color: bg?.kind === "color" ? bg.color : "#1b2a4a" },
      gradient: bg?.kind === "gradient" ? bg : { kind: "gradient", angle: 135, stops: [{ color: "#1b2a4a", at: 0 }, { color: "#000000", at: 1 }] },
      // none chosen yet: the picker opens on the library's
      image: { kind: "image", file: bg?.kind === "image" ? bg.file : "" },
      video: { kind: "video", file: bg?.kind === "video" ? bg.file : "", loop: true },
    };
    update({ background: next[kind] });
  };

  const fallback = defaultTheme(draft.kind);
  return (
    <form
      className="panel editor theme-editor"
      aria-label="Theme editor"
      // its fields are checked here, not by the browser: an imported box at 6.9% must not block Save
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.title.trim() && !unchosen) onSave({ ...draft, title: draft.title.trim(), edited: true });
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
        if (e.key === "s" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), e.currentTarget.requestSubmit());
      }}
    >
      <header className="panel-head">
        <span className="eyebrow">{draft.kind === "presentation" ? (isNew ? "New slide template" : "Edit slide template") : isNew ? `New ${draft.kind} theme` : `Edit ${draft.kind} theme`}</span>
        <span className="panel-title">{draft.title || "Untitled"}</span>
        <IconButton icon={X} label="Close the editor" onClick={close} />
      </header>
      <div className="editor-body theme-editor-body">
        <div className="theme-preview" ref={previewRef}>
          {previewWidth > 0 &&
            (draft.kind === "presentation" ? (
              // a slide template: every kind of slide it lays out
              <ol className="template-samples" aria-label="Every kind of slide">
                {templateSamples(draft).map((s, i) => <li key={i}><SlideView slide={s} theme={null} width={Math.floor((previewWidth - 12) / 2)} still /></li>)}
              </ol>
            ) : (
              <SlideView slide={SAMPLES[draft.kind] ?? SAMPLES.song!} theme={draft} width={previewWidth} />
            ))}
        </div>
        <div className="theme-controls">
          <label className="field">
            <span>Name</span>
            <input aria-label="Theme name" value={draft.title} autoFocus={isNew} onChange={(e) => update({ title: e.target.value })} />
          </label>

          <fieldset>
            <legend>Background</legend>
            <div className="row">
              <select aria-label="Background" value={bgKind} onChange={(e) => setBackgroundKind(e.target.value as BackgroundKind)}>
                <option value="none">None (transparent)</option>
                <option value="color">Colour</option>
                <option value="gradient">Gradient</option>
                <option value="image">Picture</option>
                <option value="video">Video</option>
              </select>
              {bg?.kind === "color" && (
                <input aria-label="Background colour" type="color" value={hex(bg.color, "#000000")} onChange={(e) => update({ background: { kind: "color", color: e.target.value } })} />
              )}
              {bg?.kind === "gradient" && (
                <>
                  <input aria-label="Gradient from" type="color" value={hex(bg.stops[0]?.color, "#000000")} onChange={(e) => update({ background: { ...bg, stops: [{ color: e.target.value, at: 0 }, { color: bg.stops.at(-1)?.color ?? "#000000", at: 1 }] } })} />
                  <input aria-label="Gradient to" type="color" value={hex(bg.stops.at(-1)?.color, "#000000")} onChange={(e) => update({ background: { ...bg, stops: [{ color: bg.stops[0]?.color ?? "#000000", at: 0 }, { color: e.target.value, at: 1 }] } })} />
                  <label className="field small">
                    <span>Angle</span>
                    <input aria-label="Gradient angle" type="number" step={15} value={bg.angle} onChange={(e) => update({ background: { ...bg, angle: Number(e.target.value) } })} />
                  </label>
                </>
              )}
            </div>
            {(bg?.kind === "image" || bg?.kind === "video") && (
              <BackgroundFile key={bg.kind} fill={bg} media={media} onUpload={onUpload} onChange={(background) => update({ background })} />
            )}
          </fieldset>

          {draft.kind === "presentation" ? (
            <LookControls look={lookOfTemplate(draft)} onChange={setLook} />
          ) : (
            <fieldset>
              <legend>{draft.kind === "scripture" ? "Verse text" : "Lyrics"}</legend>
              <TextControls box={draft.text ?? fallback.text!} withPosition onChange={(text) => update({ text })} />
            </fieldset>
          )}

          {draft.kind === "song" && (
            <fieldset>
              <legend>
                <label className="check">
                  <input type="checkbox" aria-label="Show credit" checked={Boolean(draft.caption)} onChange={(e) => update({ caption: e.target.checked ? fallback.caption : null })} /> Credit (title, author, copyright)
                </label>
              </legend>
              {draft.caption && <TextControls box={draft.caption} withPosition={false} onChange={(caption) => update({ caption })} />}
            </fieldset>
          )}
        </div>
      </div>
      <footer className="editor-foot">
        {!isNew && !isBuiltIn(theme) && (
          <button type="button" className="danger" onClick={() => confirm(`Delete the ${theme.kind === "presentation" ? "template" : "theme"} "${theme.title}"?`) && onDelete(theme)}>
            {theme.kind === "presentation" ? "Delete template" : "Delete theme"}
          </button>
        )}
        <span className="spacer" />
        <button type="button" onClick={close}>Cancel</button>
        {unchosen && <span className="muted">Choose the background {bg?.kind === "video" ? "video" : "picture"} first.</span>}
        <button type="submit" className="primary" disabled={!draft.title.trim() || unchosen}>Save <Kbd>{MOD}S</Kbd></button>
      </footer>
    </form>
  );
}

/** A slide template's design and its type and colours; colours that wouldn't read on the background are said so. */
function LookControls({ look, onChange }: { look: TemplateLook; onChange(patch: Partial<TemplateLook>): void }) {
  const shown = readableLook(look);
  const adjusted = (["heading", "body"] as const).filter((k) => shown[k].color !== look[k].color).length + Number(shown.muted !== look.muted);
  const font = (label: string, value: string, set: (font: string) => void) => (
    <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
      {[...new Set([value, ...TEMPLATE_FONTS])].map((f) => <option key={f} value={f}>{f}</option>)}
    </select>
  );
  return (
    <>
      <fieldset>
        <legend>Design</legend>
        <select aria-label="Design" value={look.design} onChange={(e) => onChange({ design: e.target.value as TemplateDesign })}>
          {TEMPLATE_DESIGNS.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
        </select>
        <div className="row">
          <label className="field small">
            <span>Accent</span>
            <input aria-label="Accent colour" type="color" value={hex(look.accent, "#d9a441")} onChange={(e) => onChange({ accent: e.target.value })} />
          </label>
          <label className="field small">
            <span>Labels</span>
            <input aria-label="Label colour" type="color" value={hex(look.muted, "#9aa3b2")} onChange={(e) => onChange({ muted: e.target.value })} />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Headings</legend>
        <div className="row">
          {font("Heading font", look.heading.font, (f) => onChange({ heading: { ...look.heading, font: f } }))}
          <input aria-label="Heading colour" type="color" value={hex(look.heading.color, "#ffffff")} onChange={(e) => onChange({ heading: { ...look.heading, color: e.target.value } })} />
        </div>
      </fieldset>
      <fieldset>
        <legend>Text</legend>
        <div className="row">
          {font("Text font", look.body.font, (f) => onChange({ body: { ...look.body, font: f } }))}
          <input aria-label="Text colour" type="color" value={hex(look.body.color, "#ffffff")} onChange={(e) => onChange({ body: { ...look.body, color: e.target.value } })} />
        </div>
      </fieldset>
      {adjusted > 0 && <p className="muted" role="note">{adjusted === 1 ? "One colour doesn't" : "Some colours don't"} read on the background from the back of a church: the slides use white or near-black there instead.</p>}
    </>
  );
}
