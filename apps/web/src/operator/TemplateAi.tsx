// A slide template made by AI from what the church describes ("dark blue,
// calm, for Advent"). Claude chooses only colours, fonts from the app's list
// and one of its layouts (core/templates.ts templateFromStyle); the look is
// shown on a title, a point and a passage before it is kept.
import { useMemo, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { presentationSlides, templateFromStyle, templateSlide, type TemplateStyle } from "@ewport/core";
import { SlideView } from "../SlideView.tsx";
import { templateByAi } from "../sync.ts";
import { ICON, IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

export function TemplateAiDialog({ op, onClose }: { op: Operator; onClose(): void }) {
  const [description, setDescription] = useState("");
  const [style, setStyle] = useState<TemplateStyle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useMemo(() => `theme-${crypto.randomUUID()}`, []);
  const template = useMemo(() => (style ? templateFromStyle(style, id) : null), [style, id]);
  const samples = useMemo(
    () =>
      template
        ? presentationSlides({
            id,
            title: template.title,
            looping: false,
            slides: [
              templateSlide(template, "title", ["Saved by Grace"], ["Sunday worship"]),
              templateSlide(template, "point", ["Not by works"], ["For by grace are ye saved through faith; and that not of yourselves."]),
              templateSlide(template, "text", [], ["Nothing in all creation can separate us from the love of God."]),
            ],
          })
        : [],
    [template, id],
  );

  async function make() {
    setBusy(true);
    setError("");
    try {
      setStyle(await templateByAi(description));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal sermon-plan template-ai" role="dialog" aria-label="A slide template by AI" onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}>
        <header>
          <h2>A slide template by AI</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
        </header>
        <div className="plan-body">
          <p className="muted">Describe the look: colours, a mood, a season, or your logo's colours. Claude (Anthropic) chooses its colours, fonts and layout; you see it before it is kept.</p>
          <textarea aria-label="Describe the look" className="plan-text short" placeholder="Dark blue and gold, calm, for Advent" value={description} onChange={(e) => setDescription(e.target.value)} />
          {error && <p className="form-error" role="alert">{error}</p>}
          {template && (
            <section aria-label="The look">
              <label className="field">
                <span>Name</span>
                <input aria-label="Template name" value={template.title} onChange={(e) => setStyle({ ...style!, title: e.target.value })} />
              </label>
              <ol className="document-slides">
                {samples.map((s, i) => <li key={i}><SlideView slide={s} theme={null} width={208} still /></li>)}
              </ol>
            </section>
          )}
        </div>
        <footer>
          {busy && <span className="muted">Designing…</span>}
          <span className="spacer" />
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={template ? undefined : "primary"} disabled={busy || !description.trim()} onClick={() => void make()}>
            <Sparkles {...ICON} aria-hidden /> {template ? "Try again" : "Make it"}
          </button>
          {template && (
            <button type="button" className="primary" disabled={busy || !template.title.trim()} onClick={() => void op.saveTheme(template).then(onClose)}>Keep the template</button>
          )}
        </footer>
      </div>
    </div>
  );
}
