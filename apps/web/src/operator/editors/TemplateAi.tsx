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
} from "@presenter/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { templateByAi } from "../../shared/data/sync.ts";
import {
  Button,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ICON,
  IconButton,
  Input,
  Spacer,
  TEXT,
  Textarea,
} from "../../shared/ui/index.ts";
import {
  CARD_SLIDE,
  DOCUMENT_SLIDE,
  DOCUMENT_SLIDES,
  FIELD_LABEL,
  FORM_ERROR,
  PLAN_BODY,
  PLAN_DIALOG,
  PLAN_TEXT_SHORT,
} from "../documents/classes.ts";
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
    <Dialog
      backdrop={{ onMouseDown: (e) => e.target === e.currentTarget && !busy && onClose() }}
      className={PLAN_DIALOG}
      aria-label="A slide template by AI"
      onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}
    >
      <DialogHeader>
        <DialogTitle>A slide template by AI</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
      </DialogHeader>
      <div className={PLAN_BODY}>
        <p className={TEXT.muted}>
          Describe the look: colours, a mood, a season, or your logo's colours. Claude (Anthropic)
          chooses one of the app's designs, its colours and fonts; you see it on every kind of slide
          before it is kept.
        </p>
        <Textarea
          aria-label="Describe the look"
          className={PLAN_TEXT_SHORT}
          placeholder="Dark blue and gold, calm, for Advent"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        {error && (
          <p className={FORM_ERROR} role="alert">
            {error}
          </p>
        )}
        {template && (
          <section aria-label="The look">
            {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
            <label className={FIELD_LABEL}>
              <span>Name</span>
              <Input
                aria-label="Template name"
                value={template.title}
                onChange={(e) => setStyle({ ...style!, title: e.target.value })}
              />
            </label>
            <ol data-slot="document-slides" className={DOCUMENT_SLIDES}>
              {samples.map((s, i) => (
                <li key={i} className={DOCUMENT_SLIDE}>
                  <div data-slot="card-slide" className={CARD_SLIDE}>
                    <SlideView slide={s} theme={null} width={172} still />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
      <DialogFooter>
        {busy && <span className={TEXT.muted}>Designing…</span>}
        <Spacer />
        <Button type="button" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          type="button"
          variant={template ? undefined : "primary"}
          disabled={busy || !description.trim()}
          onClick={() => void make()}
        >
          <Sparkles {...ICON} aria-hidden /> {template ? "Try again" : "Make it"}
        </Button>
        {template && (
          <Button
            type="button"
            variant="primary"
            disabled={busy || !template.title.trim()}
            onClick={() => void op.saveTheme(template).then(onClose)}
          >
            Keep the template
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
