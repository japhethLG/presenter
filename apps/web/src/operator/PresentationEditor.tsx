// A presentation's slides, edited as in PowerPoint: the slides down the side
// (add, copy, delete, drag to reorder), the slide large in the middle, where a
// text box or picture is clicked to select it, dragged to move it, pulled by
// its handles to resize it, and a text box double-clicked to type in it; and
// what is selected, and the slide's background, on the right. For any
// presentation: made by AI from a document, imported from PowerPoint, or new.
// Like the other editors it takes the library's place, so Live stays in view.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, BringToFront, Copy, ImagePlus, Plus, Redo2, SendToBack, Trash2, Type, Undo2, X,
} from "lucide-react";
import {
  applyTemplate, DEFAULT_FONT_SIZE, edited, moveRect, moveSlide, newSlide, newTextBox, presentationSlides, resizeRect, slideLabel,
  type Fill, type Handle, type Presentation, type PresentationSlide, type Rect, type TextBox, type Theme,
} from "@ewport/core";
import { mediaUrl } from "../platform.ts";
import { SlideView, STAGE_W } from "../SlideView.tsx";
import { MediaPicker } from "./MediaPicker.tsx";
import { IconButton, Kbd, MOD } from "./ui.tsx";

interface Props {
  presentation: Presentation;
  /** The slide templates to choose from (core/templates.ts). */
  templates: Theme[];
  /** Library media paths (Images/…, Videos/…), for pictures and backgrounds. */
  media: string[];
  onUpload(files: File[]): Promise<string[]>;
  onSave(p: Presentation): void;
  onClose(): void;
}

const FONTS = ["", "Arial", "Verdana", "Georgia", "Times New Roman", "Helvetica", "Trebuchet MS", "Gill Sans", "Impact"];
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const hex = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);

type Selection = { kind: "text" | "image"; i: number } | null;

/** The canvas's width: as large as its column allows, at 16:9. */
function useCanvasWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.floor(Math.min(el.clientWidth - 16, ((el.clientHeight - 16) * 16) / 9, 1280))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, Math.max(0, width)] as const;
}

/** A picture's shape, to place it on the slide without stretching it. */
async function aspectOf(path: string): Promise<number> {
  const url = await mediaUrl(path);
  if (!url) return 16 / 9;
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => {});
  return img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 16 / 9;
}

export function PresentationEditor({ presentation, templates, media, onUpload, onSave, onClose }: Props) {
  // the draft, with what came before it (undo) and after it (redo)
  const [hist, setHist] = useState({ past: [] as Presentation[], now: presentation, future: [] as Presentation[] });
  const draft = hist.now;
  const commit = (next: Presentation) => setHist((h) => ({ past: [...h.past.slice(-199), h.now], now: next, future: [] }));
  /** A change while dragging or typing: one undo step for all of it, taken when it starts (`begin`). */
  const live = (next: Presentation) => setHist((h) => ({ ...h, now: next }));
  const begin = () => setHist((h) => ({ past: [...h.past.slice(-199), h.now], now: h.now, future: [] }));
  const undo = () => setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future] } : h));
  const redo = () => setHist((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0]!, future: h.future.slice(1) } : h));

  const [index, setIndex] = useState(0);
  const [sel, setSel] = useState<Selection>(null);
  const [typing, setTyping] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [canvasRef, width] = useCanvasWidth();
  const formRef = useRef<HTMLFormElement>(null);
  const height = (width * 9) / 16;
  const at = Math.min(index, draft.slides.length - 1);
  const slide = draft.slides[at];
  const dirty = draft !== presentation;
  // slides that know their kind take a template; a PowerPoint deck's keep their own look
  const templated = draft.slides.some((s) => s.kind);
  // undo, redo and save also when the focus has fallen out of the editor (a button that disabled itself, Redo at the end)
  const keys = useRef({ undo, redo, save: () => formRef.current?.requestSubmit() });
  keys.current = { undo, redo, save: () => formRef.current?.requestSubmit() };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target !== document.body || !(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z") e.shiftKey ? keys.current.redo() : keys.current.undo();
      else if (k === "y") keys.current.redo();
      else if (k === "s") keys.current.save();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
  // a box selected: the keys (Delete, the arrows, Tab) go to the slide, unless a field is being typed in
  useEffect(() => {
    if (sel && !document.activeElement?.closest("input, textarea, select")) canvasRef.current?.focus({ preventScroll: true });
  }, [sel, canvasRef]);
  const close = () => (!dirty || confirm("Discard the changes to this presentation?")) && onClose();

  const withSlide = (s: PresentationSlide, f: (s: PresentationSlide) => PresentationSlide) => edited(f(s));
  const changeSlide = (f: (s: PresentationSlide) => PresentationSlide, how: "commit" | "live" = "commit") => {
    const next = { ...draft, slides: draft.slides.map((s, i) => (i === at ? withSlide(s, f) : s)) };
    (how === "live" ? live : commit)(next);
  };
  const text = sel?.kind === "text" ? slide?.texts[sel.i] : undefined;
  const image = sel?.kind === "image" ? slide?.images[sel.i] : undefined;
  const setBox = (patch: Partial<TextBox>) => sel?.kind === "text" && changeSlide((s) => ({ ...s, texts: s.texts.map((t, i) => (i === sel.i ? { ...t, box: { ...t.box, ...patch } } : t)) }));
  const setRect = (s: PresentationSlide, which: NonNullable<Selection>, rect: Rect): PresentationSlide =>
    which.kind === "text" ? { ...s, texts: s.texts.map((t, i) => (i === which.i ? { ...t, box: { ...t.box, rect } } : t)) } : { ...s, images: s.images.map((m, i) => (i === which.i ? { ...m, rect } : m)) };

  function selectSlide(i: number) {
    setIndex(i);
    setSel(null);
    setTyping(null);
  }

  // ---- slides

  function addSlide() {
    const template = draft.templateId ? templates.find((t) => t.id === draft.templateId) : undefined;
    commit({ ...draft, slides: [...draft.slides.slice(0, at + 1), newSlide(slide, template), ...draft.slides.slice(at + 1)] });
    selectSlide(at + 1);
  }
  function duplicateSlide() {
    if (!slide) return;
    commit({ ...draft, slides: [...draft.slides.slice(0, at + 1), structuredClone(slide), ...draft.slides.slice(at + 1)] });
    selectSlide(at + 1);
  }
  function deleteSlide() {
    if (draft.slides.length <= 1) return;
    commit({ ...draft, slides: draft.slides.filter((_, i) => i !== at) });
    selectSlide(Math.max(0, at - 1));
  }
  function reorder(from: number, to: number) {
    if (from === to || to < 0 || to >= draft.slides.length) return;
    commit(moveSlide(draft, from, to));
    selectSlide(to);
  }

  // ---- boxes

  function addText() {
    if (!slide) return;
    changeSlide((s) => ({ ...s, texts: [...s.texts, { box: newTextBox(), lines: ["Text"] }] }));
    setSel({ kind: "text", i: slide.texts.length });
    setTyping(slide.texts.length);
  }
  async function addPicture(path: string) {
    setPicking(false);
    if (!slide) return;
    const aspect = await aspectOf(path);
    // half the slide's width, or less for a tall picture, in the middle
    const w = Math.min(0.5, (0.7 * aspect * 9) / 16);
    const h = (w * 16) / 9 / aspect;
    changeSlide((s) => ({ ...s, images: [...s.images, { rect: { x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h }, file: path }] }));
    setSel({ kind: "image", i: slide.images.length });
  }
  function removeSelected() {
    if (!sel) return;
    changeSlide((s) => (sel.kind === "text" ? { ...s, texts: s.texts.filter((_, i) => i !== sel.i) } : { ...s, images: s.images.filter((_, i) => i !== sel.i) }));
    setSel(null);
    setTyping(null);
  }
  /** Brings the selected box forward (to the top) or back (to the bottom) among its kind: pictures always sit under text. */
  function arrange(front: boolean) {
    if (!sel) return;
    const list = sel.kind === "text" ? slide!.texts : slide!.images;
    const moved = [...list];
    const [x] = moved.splice(sel.i, 1);
    if (front) moved.push(x!);
    else moved.unshift(x!);
    changeSlide((s) => (sel.kind === "text" ? { ...s, texts: moved as PresentationSlide["texts"] } : { ...s, images: moved as PresentationSlide["images"] }));
    setSel({ kind: sel.kind, i: front ? moved.length - 1 : 0 });
  }

  // a drag of a box or one of its handles: one undo step, taken at the first move
  const drag = useRef<{ x: number; y: number; rect: Rect; which: NonNullable<Selection>; handle?: Handle; moved: boolean } | null>(null);
  const startDrag = (e: React.PointerEvent, which: NonNullable<Selection>, rect: Rect, handle?: Handle) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(which);
    if (typing !== null && !(which.kind === "text" && which.i === typing)) setTyping(null);
    drag.current = { x: e.clientX, y: e.clientY, rect, which, handle, moved: false };
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !slide || !width) return;
    const dx = (e.clientX - d.x) / width, dy = (e.clientY - d.y) / height;
    if (!d.moved && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 3) return;
    if (!d.moved) (begin(), (d.moved = true));
    const rect = d.handle ? resizeRect(d.rect, d.handle, dx, dy) : moveRect(d.rect, dx, dy);
    live({ ...draft, slides: draft.slides.map((s, i) => (i === at ? edited(setRect(s, d.which, rect)) : s)) });
  };
  const endDrag = () => void (drag.current = null);

  /** Nudges the selected box with the arrow keys: a little, or more with Shift. */
  function nudge(key: string, far: boolean) {
    if (!sel || !slide) return false;
    const step = far ? 0.05 : 0.005;
    const [dx, dy] = key === "ArrowLeft" ? [-step, 0] : key === "ArrowRight" ? [step, 0] : key === "ArrowUp" ? [0, -step] : [0, step];
    const rect = sel.kind === "text" ? slide.texts[sel.i]!.box.rect : slide.images[sel.i]!.rect;
    changeSlide((s) => setRect(s, sel, moveRect(rect, dx, dy)));
    return true;
  }

  function save() {
    // an edited slide's label follows its words
    onSave({ ...draft, slides: draft.slides.map((s) => (s.edited && !s.page ? { ...s, label: slideLabel(s) } : s)) });
  }

  // what the canvas draws: the slide, without the words being typed (the field shows them)
  const shown = slide && { ...slide, texts: slide.texts.map((t, i) => (i === typing ? { ...t, lines: [] } : t)) };
  const content = shown ? presentationSlides({ ...draft, slides: [shown] })[0]! : null;
  const thumbs = presentationSlides(draft);
  const scale = width / STAGE_W;
  const box = (r: Rect) => ({ left: r.x * width, top: r.y * height, width: r.width * width, height: r.height * height });
  const background: Fill | null = slide?.background ?? null;
  const bgKind = background?.kind === "image" ? "image" : background?.kind === "color" ? "color" : background ? "other" : "none";

  return (
    <form
      ref={formRef}
      className="panel editor presentation-editor"
      aria-label="Presentation editor"
      // its fields are checked here, not by the browser: an imported size of 87 must not block Save
      noValidate
      onSubmit={(e) => (e.preventDefault(), save())}
      onKeyDown={(e) => {
        const field = (e.target as HTMLElement).closest("input, textarea, select");
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key.toLowerCase() === "s") return void (e.preventDefault(), e.currentTarget.requestSubmit());
        if (field) {
          if (e.key === "Escape" && typing !== null) (e.stopPropagation(), setTyping(null));
          return;
        }
        if (mod && e.key.toLowerCase() === "z") return void (e.preventDefault(), e.stopPropagation(), e.shiftKey ? redo() : undo());
        if (mod && e.key.toLowerCase() === "y") return void (e.preventDefault(), e.stopPropagation(), redo());
        if ((e.key === "Delete" || e.key === "Backspace") && sel) return void (e.preventDefault(), e.stopPropagation(), removeSelected());
        if (e.key.startsWith("Arrow") && nudge(e.key, e.shiftKey)) return void (e.preventDefault(), e.stopPropagation());
        if (e.key === "Enter" && sel?.kind === "text") return void (e.preventDefault(), setTyping(sel.i));
        // Tab steps through the boxes, as in PowerPoint: the way to one under another
        if (e.key === "Tab" && slide && (sel || (e.target as HTMLElement).closest(".pe-canvas"))) {
          const all: NonNullable<Selection>[] = [...(slide.page ? [] : slide.images.map((_, i) => ({ kind: "image" as const, i }))), ...slide.texts.map((_, i) => ({ kind: "text" as const, i }))];
          if (!all.length) return;
          const now = sel ? all.findIndex((x) => x.kind === sel.kind && x.i === sel.i) : -1;
          e.preventDefault();
          e.stopPropagation();
          return void setSel(all[(now + (e.shiftKey ? -1 : 1) + all.length) % all.length]!);
        }
        if (e.key === "Escape") return void (e.stopPropagation(), sel ? setSel(null) : close());
      }}
    >
      <header className="panel-head">
        <span className="eyebrow">Edit presentation</span>
        <input className="panel-title-input" aria-label="Presentation title" value={draft.title} onChange={(e) => live({ ...draft, title: e.target.value })} onFocus={begin} />
        <IconButton icon={X} label="Close the editor" onClick={close} />
      </header>
      <div className="pe-toolbar" role="toolbar" aria-label="Edit">
        <button type="button" onClick={addText} disabled={!slide}><Type size={15} aria-hidden /> Text box</button>
        <button type="button" aria-expanded={picking} onClick={() => setPicking((p) => !p)} disabled={!slide}><ImagePlus size={15} aria-hidden /> Picture</button>
        <span className="sep" />
        <IconButton icon={Undo2} label={`Undo (${MOD}Z)`} disabled={!hist.past.length} onClick={undo} />
        <IconButton icon={Redo2} label={`Redo (${MOD}⇧Z)`} disabled={!hist.future.length} onClick={redo} />
        <span className="sep" />
        <select
          aria-label="Template"
          title={templated ? "The look of the slides made from a document or here" : "Only slides made from a document or in a template take one; these keep their own look"}
          disabled={!templated}
          value={draft.templateId ?? ""}
          onChange={(e) => {
            const t = templates.find((x) => x.id === e.target.value);
            if (t) commit(applyTemplate(draft, t));
          }}
        >
          {!draft.templateId && <option value="">Their own look</option>}
          {templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        <span className="sep" />
        <IconButton icon={BringToFront} label="Bring to front" disabled={!sel} onClick={() => arrange(true)} />
        <IconButton icon={SendToBack} label="Send to back" disabled={!sel} onClick={() => arrange(false)} />
        <IconButton icon={Trash2} label="Delete the selected box" disabled={!sel} onClick={removeSelected} />
        <span className="spacer" />
        <span className="muted pe-hint">{sel ? (sel.kind === "text" ? "Drag to move, pull a handle to resize, double-click to type; Tab for the next box" : "Drag to move, pull a handle to resize; Tab for the next box") : "Click a box to select it"}</span>
      </div>
      <div className="editor-body pe-body">
        <div className="pe-slides">
          <div className="pe-slides-bar">
            <IconButton icon={Plus} label="New slide" onClick={addSlide} />
            <IconButton icon={Copy} label="Duplicate the slide" disabled={!slide} onClick={duplicateSlide} />
            <IconButton icon={ArrowUp} label="Move the slide up" disabled={at <= 0} onClick={() => reorder(at, at - 1)} />
            <IconButton icon={ArrowDown} label="Move the slide down" disabled={at >= draft.slides.length - 1} onClick={() => reorder(at, at + 1)} />
            <IconButton icon={Trash2} label="Delete the slide" disabled={draft.slides.length <= 1} onClick={deleteSlide} />
          </div>
          <ol className="pe-thumbs" aria-label="Slides">
            {thumbs.map((s, i) => (
              <li
                key={i}
                className="thumb"
                data-testid="editor-slide"
                aria-current={i === at}
                draggable
                onDragStart={(e) => e.dataTransfer.setData("text/x-slide", String(i))}
                onDragOver={(e) => e.dataTransfer.types.includes("text/x-slide") && e.preventDefault()}
                onDrop={(e) => reorder(Number(e.dataTransfer.getData("text/x-slide")), i)}
                onClick={() => selectSlide(i)}
              >
                <span className="pe-num">{i + 1}</span>
                <div className="thumb-frame"><SlideView slide={s} theme={null} width={148} still /></div>
              </li>
            ))}
          </ol>
        </div>
        <div className="pe-canvas" ref={canvasRef} tabIndex={-1} onPointerDown={() => (setSel(null), setTyping(null))}>
          {width > 0 && content && slide && (
            <div className="pe-stage" style={{ width, height }} data-testid="editor-canvas">
              <SlideView slide={content} theme={null} width={width} />
              {/* pictures, then text boxes, as the slide draws them; a document's page is drawn, not edited */}
              {!slide.page && slide.images.map((m, i) => (
                <Frame key={`i${i}`} rect={box(m.rect)} label={`Picture ${i + 1}`} selected={sel?.kind === "image" && sel.i === i}
                  onDown={(e, h) => startDrag(e, { kind: "image", i }, m.rect, h)} onMove={moveDrag} onUp={endDrag} />
              ))}
              {slide.texts.map((t, i) => (
                <Frame key={`t${i}`} rect={box(t.box.rect)} label={`Text box ${i + 1}`} selected={sel?.kind === "text" && sel.i === i}
                  onDown={(e, h) => startDrag(e, { kind: "text", i }, t.box.rect, h)} onMove={moveDrag} onUp={endDrag}
                  onDoubleClick={() => (setSel({ kind: "text", i }), setTyping(i))}>
                  {typing === i && (
                    <textarea
                      className="pe-typing"
                      aria-label="Text"
                      autoFocus
                      value={t.lines.join("\n")}
                      onFocus={begin}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => changeSlide((s) => ({ ...s, texts: s.texts.map((x, j) => (j === i ? { ...x, lines: e.target.value.split("\n") } : x)) }), "live")}
                      style={{
                        fontSize: Math.max(10, (t.box.fontSize ?? DEFAULT_FONT_SIZE) * scale),
                        fontFamily: t.box.font,
                        fontWeight: t.box.bold === false ? 400 : 700,
                        fontStyle: t.box.italic ? "italic" : undefined,
                        textAlign: t.box.align,
                        color: t.box.color ?? "#ffffff",
                      }}
                    />
                  )}
                </Frame>
              ))}
            </div>
          )}
        </div>
        <div className="theme-controls pe-inspector">
          {picking && (
            <fieldset>
              <legend>Add a picture</legend>
              <MediaPicker kind="image" value="" media={media} label="a picture" onUpload={onUpload} onChange={(path) => void addPicture(path)} />
            </fieldset>
          )}
          {text && (
            <fieldset aria-label="Text box">
              <legend>Text box</legend>
              <div className="row">
                <label className="field">
                  <span>Font</span>
                  <select aria-label="Font" value={text.box.font ?? ""} onChange={(e) => setBox({ font: e.target.value || undefined })}>
                    {[...FONTS, ...(text.box.font && !FONTS.includes(text.box.font) ? [text.box.font] : [])].map((f) => <option key={f} value={f}>{f || "Default (Tahoma)"}</option>)}
                  </select>
                </label>
                <label className="field small">
                  <span>Size</span>
                  <input aria-label="Size" type="number" min={8} step={4} placeholder={String(Math.round(DEFAULT_FONT_SIZE))} value={text.box.fontSize ?? ""} onChange={(e) => setBox({ fontSize: e.target.value ? Number(e.target.value) : null })} />
                </label>
                <label className="field small">
                  <span>Colour</span>
                  <input aria-label="Text colour" type="color" value={hex(text.box.color, "#ffffff")} onChange={(e) => setBox({ color: e.target.value })} />
                </label>
              </div>
              <div className="row">
                <div className="button-group" role="group" aria-label="Align">
                  <IconButton icon={AlignLeft} label="Align left" aria-pressed={text.box.align === "left"} onClick={() => setBox({ align: "left" })} />
                  <IconButton icon={AlignCenter} label="Centre" aria-pressed={text.box.align === "center"} onClick={() => setBox({ align: "center" })} />
                  <IconButton icon={AlignRight} label="Align right" aria-pressed={text.box.align === "right"} onClick={() => setBox({ align: "right" })} />
                </div>
                <select aria-label="Vertical position" value={text.box.valign ?? "middle"} onChange={(e) => setBox({ valign: e.target.value as TextBox["valign"] })}>
                  <option value="top">Top</option>
                  <option value="middle">Middle</option>
                  <option value="bottom">Bottom</option>
                </select>
                <button type="button" className="pe-style" aria-pressed={text.box.bold !== false} onClick={() => setBox({ bold: text.box.bold === false })}><b>B</b></button>
                <button type="button" className="pe-style" aria-pressed={Boolean(text.box.italic)} onClick={() => setBox({ italic: !text.box.italic })}><i>I</i></button>
              </div>
              <div className="row">
                <label className="check"><input type="checkbox" checked={text.box.autoFit} onChange={(e) => setBox({ autoFit: e.target.checked })} /> Shrink to fit</label>
                <label className="check"><input type="checkbox" checked={text.box.shadow} onChange={(e) => setBox({ shadow: e.target.checked })} /> Shadow</label>
                <label className="check"><input type="checkbox" checked={text.box.outline} onChange={(e) => setBox({ outline: e.target.checked })} /> Outline</label>
              </div>
              <label className="field">
                <span>Text</span>
                <textarea aria-label="Text box words" rows={4} value={text.lines.join("\n")} onFocus={begin}
                  onChange={(e) => changeSlide((s) => ({ ...s, texts: s.texts.map((x, j) => (j === sel!.i ? { ...x, lines: e.target.value.split("\n") } : x)) }), "live")} />
              </label>
            </fieldset>
          )}
          {image && (
            <fieldset aria-label="Picture">
              <legend>Picture</legend>
              <MediaPicker kind="image" value={image.file} media={media} label="the picture" onUpload={onUpload}
                onChange={(file) => changeSlide((s) => ({ ...s, images: s.images.map((m, j) => (j === sel!.i ? { ...m, file } : m)) }))} />
            </fieldset>
          )}
          {slide && (
            <fieldset aria-label="Slide">
              <legend>Slide {at + 1} of {draft.slides.length}</legend>
              <div className="row">
                <select aria-label="Slide background" value={bgKind} onChange={(e) => {
                  const k = e.target.value;
                  changeSlide((s) => ({ ...s, background: k === "none" ? null : k === "color" ? { kind: "color", color: background?.kind === "color" ? background.color : "#000000" } : { kind: "image", file: background?.kind === "image" ? background.file : "" } }));
                }}>
                  <option value="none">No background</option>
                  <option value="color">Colour</option>
                  <option value="image">Picture</option>
                  {bgKind === "other" && <option value="other">As imported</option>}
                </select>
                {background?.kind === "color" && (
                  <input aria-label="Background colour" type="color" value={hex(background.color, "#000000")} onChange={(e) => changeSlide((s) => ({ ...s, background: { kind: "color", color: e.target.value } }))} />
                )}
              </div>
              {background?.kind === "image" && (
                <MediaPicker kind="image" value={background.file} media={media} label="a background picture" onUpload={onUpload} onChange={(file) => changeSlide((s) => ({ ...s, background: { kind: "image", file } }))} />
              )}
              {slide.edited && slide.kind && <p className="muted">Changed here: no longer only the document's own words.</p>}
            </fieldset>
          )}
        </div>
      </div>
      <footer className="editor-foot">
        <span className="spacer" />
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="primary" disabled={!draft.title.trim()}>Save <Kbd>{MOD}S</Kbd></button>
      </footer>
    </form>
  );
}

/** A box on the canvas: where a text box or picture is, to select, drag and resize; its handles when selected. */
function Frame({ rect, label, selected, onDown, onMove, onUp, onDoubleClick, children }: {
  rect: React.CSSProperties; label: string; selected: boolean;
  onDown(e: React.PointerEvent, handle?: Handle): void; onMove(e: React.PointerEvent): void; onUp(): void;
  onDoubleClick?(): void; children?: React.ReactNode;
}) {
  return (
    <div
      className={`pe-box${selected ? " selected" : ""}`}
      style={rect}
      role="button"
      aria-label={label}
      aria-pressed={selected}
      data-testid="editor-box"
      onPointerDown={(e) => onDown(e)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onDoubleClick={onDoubleClick}
    >
      {children}
      {selected && HANDLES.map((h) => (
        <span key={h} className={`pe-handle ${h}`} data-handle={h} onPointerDown={(e) => onDown(e, h)} onPointerMove={onMove} onPointerUp={onUp} />
      ))}
    </div>
  );
}
