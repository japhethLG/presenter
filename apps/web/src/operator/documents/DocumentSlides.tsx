// Slides and verses from a document, by AI: a sermon, or anything else (an
// announcement, a report). The document is numbered here into blocks, a
// sentence, an item of a list or a heading each (core documentBlocks); the
// server asks Claude for its outline as slides, by block numbers only, so the
// slides are the document's own words, in its order and structure. Three
// steps: the document; its outline, which the operator can send back with
// feedback as many times as needed; then the slides, the Bible passages it
// uses and, for a sermon, songs from the library. Nothing is added until the
// operator chooses what to keep.
import { useEffect, useMemo, useState } from "react";
import { Sparkles, Upload, X } from "lucide-react";
import {
  documentBlocks,
  parsePassage,
  presentationSlides,
  slidesFromPlan,
  templateOf,
  type DocBlock,
  type DocParagraph,
  type DocumentPlan,
  type LeftOutWhy,
  type NewScheduleItem,
  type SlideKind,
} from "@ewport/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { slidesByAi } from "../../shared/data/sync.ts";
import { ICON, IconButton } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

const WHEN = ["opening", "before the sermon", "response", "closing"];
const HOW: Record<DocumentPlan["passages"][number]["how"], string> = {
  cited: "reference given",
  named: "named in words",
  quoted: "quoted, no reference",
};
const KIND: Record<SlideKind, string> = {
  title: "Title",
  section: "Section",
  point: "Point",
  text: "Text",
  quote: "Quotation",
  closing: "Closing",
};
const WHY: Record<LeftOutWhy, string> = {
  cue: "a cue for the speaker",
  note: "a note to the speaker",
  repeat: "said again",
};

type Source = { name: string; bytes: ArrayBuffer; paragraphs: DocParagraph[] };

async function read(name: string, bytes: ArrayBuffer): Promise<DocParagraph[]> {
  const d = await import("../../shared/data/documents.ts");
  if (/\.docx$/i.test(name)) return d.readDocx(bytes);
  if (/\.pdf$/i.test(name)) return (await d.readPdf(bytes)).paragraphs;
  return new TextDecoder()
    .decode(bytes)
    .split(/\r?\n/)
    .map((text) => ({ text, kind: "text" as const }));
}

export function DocumentSlidesDialog({
  doc,
  onClose,
}: {
  doc?: { name: string; bytes: ArrayBuffer };
  onClose(): void;
}) {
  const op = useOperatorContext();
  const [source, setSource] = useState<Source | null>(null);
  const [text, setText] = useState("");
  // each answer, the first and each revision, with the feedback that asked for it
  const [rounds, setRounds] = useState<{ plan: DocumentPlan; feedback?: string }[]>([]);
  const plan = rounds.at(-1)?.plan ?? null;
  const [step, setStep] = useState<"document" | "outline" | "slides">("document");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [withSlides, setWithSlides] = useState(true);
  const [keep, setKeep] = useState(true);
  const bibleIds = [...op.bibles.keys()];
  const [bibleId, setBibleId] = useState(op.defaultBible ?? "");
  const bible =
    op.bibles.get(bibleId) ??
    op.bibles.get(op.defaultBible ?? "") ??
    op.bibles.get(bibleIds[0] ?? "");
  const pastedId = useMemo(() => `ai:${crypto.randomUUID()}`, []);
  const [templateId, setTemplateId] = useState(
    () => templateOf(op.settings.presentationTemplateId, op.themes).id,
  );
  const template = templateOf(templateId, op.themes);

  async function choose(name: string, bytes: ArrayBuffer) {
    setError("");
    try {
      setSource({ name, bytes, paragraphs: await read(name, bytes) });
    } catch (e) {
      setError(`${name}: ${(e as Error).message}`);
    }
  }
  useEffect(() => void (doc && choose(doc.name, doc.bytes)), [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  const paragraphs = useMemo(
    () =>
      source?.paragraphs ??
      text.split(/\r?\n/).map((t): DocParagraph => ({ text: t, kind: "text" })),
    [source, text],
  );
  const blocks = useMemo(() => documentBlocks(paragraphs), [paragraphs]);
  const name = source?.name.replace(/\.(docx|pdf|txt)$/i, "");

  /** The outline from Claude: the first, or, with feedback, a revision of the last. */
  async function ask(revise?: string) {
    setBusy(true);
    setError("");
    try {
      const songs = op.songs.map((s) => ({
        id: s.id,
        title: s.title,
        tags: s.tags,
        first: s.sections[0]?.lines[0] ?? "",
      }));
      const p = await slidesByAi({
        blocks: blocks.map(({ id, text, kind }) => ({ id, text, kind })),
        songs,
        ...(revise && plan ? { previous: plan, feedback: revise } : {}),
      });
      setRounds((r) => (revise ? [...r, { plan: p, feedback: revise }] : [{ plan: p }]));
      if (!revise || !title) setTitle(p.title || name || "");
      setFeedback("");
      setStep("outline");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const deck = useMemo(
    () =>
      plan?.slides.length
        ? slidesFromPlan(
            plan,
            blocks,
            source ? `ai:${source.name}` : pastedId,
            title || plan.title,
            template,
          )
        : null,
    [plan, blocks, source, pastedId, title, template],
  );
  // in the order the document comes to them, each once, with the sentence it came from
  const passages = useMemo(() => {
    if (!plan || !bible) return [];
    const seen = new Set<string>();
    return [...plan.passages]
      .sort((a, b) => a.at - b.at)
      .filter((p) => !seen.has(p.ref) && seen.add(p.ref))
      .map((p) => ({
        ...p,
        ok: Boolean(parsePassage(p.ref, bible.books)),
        sentence: blocks[p.at - 1]?.text ?? "",
      }));
  }, [plan, bible, blocks]);
  const songOf = (id: string) => op.songs.find((s) => s.id === id);
  const toggle = (key: string) =>
    setLeft((s) => {
      if (s.has(key)) {
        s.delete(key);
        return new Set(s);
      }
      return new Set(s.add(key));
    });

  async function add(newSchedule: boolean) {
    if (!plan) return;
    setBusy(true);
    try {
      const songs = (when: string) =>
        plan.songs
          .filter((s) => s.when === when && !left.has(`song:${s.id}`) && songOf(s.id))
          .map(
            (s): NewScheduleItem => ({ type: "song", songId: s.id, title: songOf(s.id)!.title }),
          );
      const passageItems = passages
        .filter((p) => p.ok && !left.has(`ref:${p.ref}`))
        .map(
          (p): NewScheduleItem => ({
            type: "scripture",
            bibleId: bible!.abbrev,
            passage: p.ref,
            title: `${p.ref} (${bible!.abbrev})`,
          }),
        );
      // the slides are a PowerPoint file of their own; the document, kept, is its pages
      // (the pages first: LibreOffice draws the slides after, while the operator goes on)
      if (source && keep) await op.addPages(source.name, source.bytes, true);
      if (deck && withSlides) await op.addDeck(deck);
      const slides: NewScheduleItem[] =
        deck && withSlides
          ? [{ type: "presentation", presentationId: deck.id, title: deck.title }]
          : [];
      // the order of a service: songs to begin, the readings, the sermon, songs to respond and to close
      const others = plan.songs
        .filter((s) => !WHEN.includes(s.when) && !left.has(`song:${s.id}`) && songOf(s.id))
        .map((s): NewScheduleItem => ({ type: "song", songId: s.id, title: songOf(s.id)!.title }));
      const items = [
        ...songs("opening"),
        ...songs("before the sermon"),
        ...passageItems,
        ...slides,
        ...songs("response"),
        ...songs("closing"),
        ...others,
      ];
      op.applyPlan(title.trim() || plan.title, items, newSchedule);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        className="modal sermon-plan"
        role="dialog"
        aria-label="Slides and verses from a document"
        onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}
      >
        <header>
          <h2>Slides and verses from a document</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
        </header>
        {step === "document" || !plan ? (
          <div className="plan-body">
            <p className="muted">
              The document is sent to Claude (Anthropic), which chooses which of its sentences go on
              each slide, finds the Bible passages it uses, and, for a sermon, suggests songs from
              the library. The slides keep the document's own words: Claude picks sentences, it
              doesn't write them.
            </p>
            <div className="plan-row">
              <label className="button-like">
                <Upload {...ICON} aria-hidden /> Choose a file…
                <input
                  type="file"
                  hidden
                  aria-label="Document file"
                  accept=".docx,.pdf,.txt"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void f.arrayBuffer().then((b) => choose(f.name, b));
                  }}
                />
              </label>
              <span className="muted" data-testid="document-source">
                {source
                  ? `${source.name} · ${blocks.length} sentences and headings`
                  : "Word, PDF or text, or paste it below"}
              </span>
              {source && (
                <button type="button" onClick={() => setSource(null)}>
                  Paste text instead
                </button>
              )}
            </div>
            {!source && (
              <textarea
                aria-label="Document text"
                className="plan-text"
                placeholder="The sermon's notes or manuscript, or any other document"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </div>
        ) : step === "outline" ? (
          <Outline
            plan={plan}
            blocks={blocks}
            rounds={rounds}
            feedback={feedback}
            onFeedback={setFeedback}
            error={error}
          />
        ) : (
          <div className="plan-body plan-result">
            <label className="field">
              <span>Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            {deck && (
              <section aria-label="Slides">
                <div className="plan-row">
                  <label className="check eyebrow-check">
                    <input
                      type="checkbox"
                      checked={withSlides}
                      onChange={(e) => setWithSlides(e.target.checked)}
                    />{" "}
                    <span className="eyebrow">Slides · {deck.slides.length}</span>
                  </label>
                  <span className="spacer" />
                  <select
                    aria-label="Template"
                    title="The slides' look"
                    value={template.id}
                    onChange={(e) => setTemplateId(e.target.value)}
                  >
                    {op.templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
                <ol className="document-slides">
                  {presentationSlides(deck).map((s, i) => (
                    <li key={i}>
                      <div className="card-slide">
                        <SlideView slide={s} theme={null} width={172} still />
                      </div>
                      <span className="card-n">{i + 1}</span>
                    </li>
                  ))}
                </ol>
                {source && withSlides && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={keep}
                      onChange={(e) => setKeep(e.target.checked)}
                    />{" "}
                    Keep {source.name} too, as its pages
                  </label>
                )}
              </section>
            )}
            <section aria-label="Passages">
              <div className="plan-row">
                <h3 className="eyebrow">Passages</h3>
                <span className="spacer" />
                {bible && (
                  <select
                    aria-label="Bible"
                    value={bible.abbrev}
                    onChange={(e) => setBibleId(e.target.value)}
                  >
                    {bibleIds.map((id) => (
                      <option key={id} value={id}>
                        {op.bibles.get(id)!.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {!bible ? (
                <p className="muted">
                  There are no Bibles in the library yet: import one to add passages.
                </p>
              ) : passages.length ? (
                <ul className="document-list">
                  {passages.map((p) => (
                    <li key={p.ref}>
                      <label className="check passage-check">
                        <input
                          type="checkbox"
                          disabled={!p.ok}
                          checked={p.ok && !left.has(`ref:${p.ref}`)}
                          onChange={() => toggle(`ref:${p.ref}`)}
                        />
                        <span className="document-item-title" data-testid="plan-passage">
                          {p.ref}
                        </span>
                        <span className={`passage-how ${p.how}`} data-testid="plan-passage-how">
                          {p.ok ? HOW[p.how] : "not in this Bible"}
                        </span>
                        <span className="muted passage-sentence" title={p.sentence}>
                          “{p.sentence}”
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">None found.</p>
              )}
            </section>
            {plan.kind === "sermon" && (
              <section aria-label="Songs">
                <h3 className="eyebrow">Songs from the library</h3>
                {plan.songs.length ? (
                  <ul className="document-list">
                    {plan.songs.map((s) => (
                      <li key={s.id}>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={!left.has(`song:${s.id}`)}
                            onChange={() => toggle(`song:${s.id}`)}
                          />
                          <span className="document-item-title" data-testid="plan-song">
                            {songOf(s.id)?.title ?? s.id}
                          </span>
                          <span className="muted">
                            {s.when} · {s.reason}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No song in the library fits it.</p>
                )}
              </section>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
        <footer>
          {busy && (
            <span className="muted">
              {step === "slides" ? "Adding…" : "Claude is reading it… this takes up to a minute."}
            </span>
          )}
          <span className="spacer" />
          {step === "document" || !plan ? (
            <>
              <button type="button" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              {plan && (
                <button type="button" disabled={busy} onClick={() => setStep("outline")}>
                  Back to the outline
                </button>
              )}
              <button
                type="button"
                className="primary"
                disabled={busy || !blocks.length}
                onClick={() => void ask()}
              >
                <Sparkles {...ICON} aria-hidden /> Propose an outline
              </button>
            </>
          ) : step === "outline" ? (
            <>
              <button type="button" onClick={() => setStep("document")} disabled={busy}>
                Back
              </button>
              <button
                type="button"
                disabled={busy || !feedback.trim()}
                onClick={() => void ask(feedback.trim())}
              >
                <Sparkles {...ICON} aria-hidden /> Revise the outline
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy || !plan.slides.length}
                onClick={() => setStep("slides")}
              >
                Make the slides
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setStep("outline")} disabled={busy}>
                Back to the outline
              </button>
              <button type="button" onClick={() => void add(false)} disabled={busy}>
                Add to this schedule
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => void add(true)}
                disabled={busy}
              >
                Make a new schedule
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

/** Blocks' words, from one number to another, for a line of the outline; without `skip` (a heading, what is left out). */
const words = (
  blocks: DocBlock[],
  from: number,
  to: number,
  skip: (id: number) => boolean = () => false,
) =>
  blocks
    .filter((b) => b.id >= from && b.id <= to && !skip(b.id))
    .map((b) => b.text)
    .join(" ");

/**
 * The outline Claude proposes: each slide in order (its kind, the section it
 * is under, its heading and the start of its text), what it left out and
 * why, anything on no slide, and a box for what to change.
 */
function Outline({
  plan,
  blocks,
  rounds,
  feedback,
  onFeedback,
  error,
}: {
  plan: DocumentPlan;
  blocks: DocBlock[];
  rounds: { feedback?: string }[];
  feedback: string;
  onFeedback(f: string): void;
  error: string;
}) {
  const text = (id: number | null) => (id === null ? "" : (blocks[id - 1]?.text ?? ""));
  const left = (id: number) => plan.left.some((l) => id >= l.from && id <= l.to);
  return (
    <div className="plan-body plan-result outline">
      <p className={`outline-source ${plan.structure}`} data-testid="outline-source">
        <strong>
          {plan.structure === "document"
            ? "The document's own outline"
            : "An outline Claude proposes"}
        </strong>
        {plan.structure === "proposed" && " (the document doesn't mark one)"}
        {plan.note && <>. {plan.note}</>}
      </p>
      {rounds.length > 1 && (
        <ol className="outline-rounds" aria-label="Rounds">
          {rounds.map((r, i) => (
            <li key={i}>{i === 0 ? "First outline" : <>You asked: “{r.feedback}”</>}</li>
          ))}
        </ol>
      )}
      <section aria-label="Outline">
        <h3 className="eyebrow">Slides · {plan.slides.length}</h3>
        <ol className="outline-list">
          {plan.slides.map((s, i) => (
            <li key={i} className={`outline-item ${s.kind}`} data-testid="outline-item">
              <span className="outline-kind">{KIND[s.kind]}</span>
              <span className="outline-words">
                {s.section !== null && s.section !== s.heading && (
                  <span className="outline-section">{text(s.section)}</span>
                )}
                {s.heading !== null && <span className="outline-heading">{text(s.heading)}</span>}
                <span className="outline-body muted">
                  {words(blocks, s.from, s.to, (id) => id === s.heading || left(id))}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>
      {(plan.left.length > 0 || plan.unplaced.length > 0) && (
        <section aria-label="Not on the slides">
          <h3 className="eyebrow">Not on the slides</h3>
          <ul className="document-list outline-left">
            {plan.left.map((l, i) => (
              <li key={i} data-testid="outline-left">
                <span className="outline-why">{WHY[l.why]}</span>{" "}
                <span className="muted">“{words(blocks, l.from, l.to)}”</span>
              </li>
            ))}
            {plan.unplaced.map((n) => (
              <li key={`u${n}`} className="unplaced" data-testid="outline-unplaced">
                <span className="outline-why">missing: on no slide</span>{" "}
                <span className="muted">“{text(n)}”</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <label className="field">
        <span>
          What should change? Claude revises the outline, still only with the document's own words.
        </span>
        <textarea
          aria-label="Feedback"
          className="plan-text short"
          placeholder="e.g. “Put the paratrooper story on a slide of its own”, “Make each guideline one slide”, “Leave out the definition”"
          value={feedback}
          onChange={(e) => onFeedback(e.target.value)}
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
