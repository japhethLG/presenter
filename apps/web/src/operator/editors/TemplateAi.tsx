// A slide template made by AI from what the church describes ("dark blue,
// calm, for Advent"). Claude chooses only one of the app's design families,
// colours and fonts from its list (core/templates.ts templateFromStyle); the
// look is shown on every kind of slide before it is kept.
import { useMemo, useState } from "react";
import { Sparkles, X } from "lucide-react";
import {
  presentationSlides,
  TEMPLATE_SAMPLE,
  templateFromStyle,
  templateSlide,
  type SlideContent,
  type TemplateStyle,
  type Theme,
} from "@ewport/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { templateByAi } from "../../shared/data/sync.ts";
import { ICON, IconButton } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

/** A slide template on every kind of slide, with a sermon's words (Decision-Making's). */
const templateSamples = (t: Theme): SlideContent[] =>
  presentationSlides({
    id: t.id,
    title: t.title,
    looping: false,
    slides: TEMPLATE_SAMPLE.map((c) => templateSlide(t, c.kind, c.heading, c.body, c.section)),
  });

export function TemplateAiDialog({ onClose }: { onClose(): void }) {
  const op = useOperatorContext();
  const [description, setDescription] = useState("");
  const [style, setStyle] = useState<TemplateStyle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useMemo(() => `theme-${crypto.randomUUID()}`, []);
  const template = useMemo(() => (style ? templateFromStyle(style, id) : null), [style, id]);
  const samples = useMemo(() => (template ? templateSamples(template) : []), [template]);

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
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        className="modal sermon-plan template-ai"
        role="dialog"
        aria-label="A slide template by AI"
        onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}
      >
        <header>
          <h2>A slide template by AI</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
        </header>
        <div className="plan-body">
          <p className="muted">
            Describe the look: colours, a mood, a season, or your logo's colours. Claude (Anthropic)
            chooses one of the app's designs, its colours and fonts; you see it on every kind of
            slide before it is kept.
          </p>
          <textarea
            aria-label="Describe the look"
            className="plan-text short"
            placeholder="Dark blue and gold, calm, for Advent"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {template && (
            <section aria-label="The look">
              <label className="field">
                <span>Name</span>
                <input
                  aria-label="Template name"
                  value={template.title}
                  onChange={(e) => setStyle({ ...style!, title: e.target.value })}
                />
              </label>
              <ol className="document-slides">
                {samples.map((s, i) => (
                  <li key={i}>
                    <div className="card-slide">
                      <SlideView slide={s} theme={null} width={172} still />
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
        <footer>
          {busy && <span className="muted">Designing…</span>}
          <span className="spacer" />
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={template ? undefined : "primary"}
            disabled={busy || !description.trim()}
            onClick={() => void make()}
          >
            <Sparkles {...ICON} aria-hidden /> {template ? "Try again" : "Make it"}
          </button>
          {template && (
            <button
              type="button"
              className="primary"
              disabled={busy || !template.title.trim()}
              onClick={() => void op.saveTheme(template).then(onClose)}
            >
              Keep the template
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
