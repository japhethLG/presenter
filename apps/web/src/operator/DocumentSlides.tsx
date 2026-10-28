// Slides and verses from a document, by AI: a sermon, or anything else (an
// announcement, a report). The document is numbered here into blocks, a
// sentence or a heading each (core documentBlocks); the server asks Claude
// which blocks make each slide, which Bible passages the document uses and
// where, and, for a sermon, which of the library's songs fit. Claude answers
// with numbers only, so the slides are the document's own words. Nothing is
// added until the operator chooses what to keep.
import { useEffect, useMemo, useState } from "react";
import { Sparkles, Upload, X } from "lucide-react";
import { documentBlocks, parsePassage, presentationSlides, slidesFromPlan, templateOf, type DocParagraph, type DocumentPlan, type NewScheduleItem } from "@ewport/core";
import { SlideView } from "../SlideView.tsx";
import { slidesByAi } from "../sync.ts";
import { ICON, IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

const WHEN = ["opening", "before the sermon", "response", "closing"];
const HOW: Record<DocumentPlan["passages"][number]["how"], string> = { cited: "reference given", named: "named in words", quoted: "quoted, no reference" };

type Source = { name: string; bytes: ArrayBuffer; paragraphs: DocParagraph[] };

async function read(name: string, bytes: ArrayBuffer): Promise<DocParagraph[]> {
  const d = await import("../documents.ts");
  if (/\.docx$/i.test(name)) return d.readDocx(bytes);
  if (/\.pdf$/i.test(name)) return (await d.readPdf(bytes)).paragraphs;
  return new TextDecoder().decode(bytes).split(/\r?\n/).map((text) => ({ text, kind: "text" as const }));
}

export function DocumentSlidesDialog({ op, doc, onClose }: { op: Operator; doc?: { name: string; bytes: ArrayBuffer }; onClose(): void }) {
  const [source, setSource] = useState<Source | null>(null);
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<DocumentPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [withSlides, setWithSlides] = useState(true);
  const [keep, setKeep] = useState(true);
  const bibleIds = [...op.bibles.keys()];
  const [bibleId, setBibleId] = useState(bibleIds[0] ?? "");
  const bible = op.bibles.get(bibleId) ?? op.bibles.get(bibleIds[0] ?? "");
  const pastedId = useMemo(() => `ai:${crypto.randomUUID()}`, []);
  const [templateId, setTemplateId] = useState(() => templateOf(op.settings.presentationTemplateId, op.themes).id);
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

  const paragraphs = useMemo(() => source?.paragraphs ?? text.split(/\r?\n/).map((t): DocParagraph => ({ text: t, kind: "text" })), [source, text]);
  const blocks = useMemo(() => documentBlocks(paragraphs), [paragraphs]);
  const name = source?.name.replace(/\.(docx|pdf|txt)$/i, "");

  async function makeSlides() {
    setBusy(true);
    setError("");
    try {
      const songs = op.songs.map((s) => ({ id: s.id, title: s.title, tags: s.tags, first: s.sections[0]?.lines[0] ?? "" }));
      const p = await slidesByAi({ blocks: blocks.map(({ id, text, kind }) => ({ id, text, kind })), songs });
      setPlan(p);
      setTitle(p.title || name || "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const deck = useMemo(() => (plan?.slides.length ? slidesFromPlan(plan, blocks, source ? `ai:${source.name}` : pastedId, title || plan.title, template) : null), [plan, blocks, source, pastedId, title, template]);
  // in the order the document comes to them, each once, with the sentence it came from
  const passages = useMemo(() => {
    if (!plan || !bible) return [];
    const seen = new Set<string>();
    return [...plan.passages]
      .sort((a, b) => a.at - b.at)
      .filter((p) => !seen.has(p.ref) && seen.add(p.ref))
      .map((p) => ({ ...p, ok: Boolean(parsePassage(p.ref, bible.books)), sentence: blocks[p.at - 1]?.text ?? "" }));
  }, [plan, bible, blocks]);
  const songOf = (id: string) => op.songs.find((s) => s.id === id);
  const toggle = (key: string) => setLeft((s) => (s.has(key) ? (s.delete(key), new Set(s)) : new Set(s.add(key))));

  async function add(newSchedule: boolean) {
    if (!plan) return;
    setBusy(true);
    try {
      const songs = (when: string) => plan.songs.filter((s) => s.when === when && !left.has(`song:${s.id}`) && songOf(s.id)).map((s): NewScheduleItem => ({ type: "song", songId: s.id, title: songOf(s.id)!.title }));
      const passageItems = passages.filter((p) => p.ok && !left.has(`ref:${p.ref}`)).map((p): NewScheduleItem => ({ type: "scripture", bibleId: bible!.abbrev, passage: p.ref, title: `${p.ref} (${bible!.abbrev})` }));
      // the slides are a PowerPoint file of their own; the document, kept, is its pages
      if (deck && withSlides) await op.addDeck(deck);
      if (source && keep) await op.addPages(source.name, source.bytes, true);
      const slides: NewScheduleItem[] = deck && withSlides ? [{ type: "presentation", presentationId: deck.id, title: deck.title }] : [];
      // the order of a service: songs to begin, the readings, the sermon, songs to respond and to close
      const others = plan.songs.filter((s) => !WHEN.includes(s.when) && !left.has(`song:${s.id}`) && songOf(s.id)).map((s): NewScheduleItem => ({ type: "song", songId: s.id, title: songOf(s.id)!.title }));
      const items = [...songs("opening"), ...songs("before the sermon"), ...passageItems, ...slides, ...songs("response"), ...songs("closing"), ...others];
      op.applyPlan(title.trim() || plan.title, items, newSchedule);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal sermon-plan" role="dialog" aria-label="Slides and verses from a document" onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}>
        <header>
          <h2>Slides and verses from a document</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
        </header>
        {!plan ? (
          <div className="plan-body">
            <p className="muted">
              The document is sent to Claude (Anthropic), which chooses which of its sentences go on each slide, finds the Bible passages it uses, and,
              for a sermon, suggests songs from the library. The slides keep the document's own words: Claude picks sentences, it doesn't write them.
            </p>
            <div className="plan-row">
              <label className="button-like">
                <Upload {...ICON} aria-hidden /> Choose a file…
                <input type="file" hidden aria-label="Document file" accept=".docx,.pdf,.txt" onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void f.arrayBuffer().then((b) => choose(f.name, b));
                }} />
              </label>
              <span className="muted" data-testid="document-source">{source ? `${source.name} · ${blocks.length} sentences and headings` : "Word, PDF or text, or paste it below"}</span>
              {source && <button type="button" onClick={() => setSource(null)}>Paste text instead</button>}
            </div>
            {!source && <textarea aria-label="Document text" className="plan-text" placeholder="The sermon's notes or manuscript, or any other document" value={text} onChange={(e) => setText(e.target.value)} />}
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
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
                    <input type="checkbox" checked={withSlides} onChange={(e) => setWithSlides(e.target.checked)} /> <span className="eyebrow">Slides · {deck.slides.length}</span>
                  </label>
                  <span className="spacer" />
                  <select aria-label="Template" title="The slides' look" value={template.id} onChange={(e) => setTemplateId(e.target.value)}>
                    {op.templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                  </select>
                </div>
                <ol className="document-slides">
                  {presentationSlides(deck).map((s, i) => <li key={i}><SlideView slide={s} theme={null} width={168} still /></li>)}
                </ol>
                {source && withSlides && (
                  <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep {source.name} too, as its pages</label>
                )}
              </section>
            )}
            <section aria-label="Passages">
              <div className="plan-row">
                <h3 className="eyebrow">Passages</h3>
                <span className="spacer" />
                {bible && (
                  <select aria-label="Bible" value={bible.abbrev} onChange={(e) => setBibleId(e.target.value)}>
                    {bibleIds.map((id) => <option key={id} value={id}>{op.bibles.get(id)!.name}</option>)}
                  </select>
                )}
              </div>
              {!bible ? (
                <p className="muted">There are no Bibles in the library yet: import one to add passages.</p>
              ) : passages.length ? (
                <ul className="document-list">
                  {passages.map((p) => (
                    <li key={p.ref}>
                      <label className="check passage-check">
                        <input type="checkbox" disabled={!p.ok} checked={p.ok && !left.has(`ref:${p.ref}`)} onChange={() => toggle(`ref:${p.ref}`)} />
                        <span className="document-item-title" data-testid="plan-passage">{p.ref}</span>
                        <span className={`passage-how ${p.how}`} data-testid="plan-passage-how">{p.ok ? HOW[p.how] : "not in this Bible"}</span>
                        <span className="muted passage-sentence" title={p.sentence}>“{p.sentence}”</span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">None found.</p>}
            </section>
            {plan.kind === "sermon" && (
              <section aria-label="Songs">
                <h3 className="eyebrow">Songs from the library</h3>
                {plan.songs.length ? (
                  <ul className="document-list">
                    {plan.songs.map((s) => (
                      <li key={s.id}>
                        <label className="check">
                          <input type="checkbox" checked={!left.has(`song:${s.id}`)} onChange={() => toggle(`song:${s.id}`)} />
                          <span className="document-item-title" data-testid="plan-song">{songOf(s.id)?.title ?? s.id}</span>
                          <span className="muted">{s.when} · {s.reason}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted">No song in the library fits it.</p>}
              </section>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
        )}
        <footer>
          {busy && <span className="muted">{plan ? "Adding…" : "Making the slides… this takes up to a minute."}</span>}
          <span className="spacer" />
          {!plan ? (
            <>
              <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="button" className="primary" disabled={busy || !blocks.length} onClick={() => void makeSlides()}><Sparkles {...ICON} aria-hidden /> Make slides</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setPlan(null)} disabled={busy}>Back</button>
              <button type="button" onClick={() => void add(false)} disabled={busy}>Add to this schedule</button>
              <button type="button" className="primary" onClick={() => void add(true)} disabled={busy}>Make a new schedule</button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
