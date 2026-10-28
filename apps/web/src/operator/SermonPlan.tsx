// A service planned from a sermon. The references are found here, without AI
// (core/document.ts); the server asks Claude for slides of the sermon's main
// points and songs from the library that fit. Nothing is added until the
// operator chooses what to keep.
import { useMemo, useState } from "react";
import { Sparkles, Upload, X } from "lucide-react";
import { findReferences, parsePassage, presentationSlides, slidesFromOutline, type DocParagraph, type NewScheduleItem, type Presentation } from "@ewport/core";
import { SlideView } from "../SlideView.tsx";
import { planFromSermon, type SermonPlan } from "../sync.ts";
import { ICON, IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

const WHEN = ["opening", "before the sermon", "response", "closing"];

export function SermonPlanDialog({ op, onClose }: { op: Operator; onClose(): void }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState("");
  const [plan, setPlan] = useState<SermonPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [withSlides, setWithSlides] = useState(true);
  const bibleIds = [...op.bibles.keys()];
  const [bibleId, setBibleId] = useState(bibleIds[0] ?? "");
  const bible = op.bibles.get(bibleId) ?? op.bibles.get(bibleIds[0] ?? "");

  async function readFile(f: File) {
    setError("");
    try {
      const bytes = await f.arrayBuffer();
      const d = await import("../documents.ts");
      const paragraphs: DocParagraph[] = /\.docx$/i.test(f.name) ? await d.readDocx(bytes) : /\.pdf$/i.test(f.name) ? (await d.readPdf(bytes)).paragraphs : new TextDecoder().decode(bytes).split(/\r?\n/).map((t) => ({ text: t, kind: "text" as const }));
      setText(paragraphs.map((p) => p.text).join("\n").replace(/\n{3,}/g, "\n\n").trim());
      setFile(f.name);
    } catch (e) {
      setError(`${f.name}: ${(e as Error).message}`);
    }
  }

  async function makePlan() {
    setBusy(true);
    setError("");
    try {
      const references = bible ? findReferences(text, bible.books) : [];
      const songs = op.songs.map((s) => ({ id: s.id, title: s.title, tags: s.tags, first: s.sections[0]?.lines[0] ?? "" }));
      const p = await planFromSermon({ sermon: text, references, songs });
      setPlan(p);
      setTitle(p.title);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const passages = useMemo(() => (plan && bible ? plan.passages.map((r) => ({ ref: r, ok: Boolean(parsePassage(r, bible.books)) })) : []), [plan, bible]);
  const deck: Presentation | null = useMemo(() => {
    if (!plan?.slides.length) return null;
    return slidesFromOutline(plan.slides, `ai:${crypto.randomUUID()}`, title || plan.title);
  }, [plan, title]);
  const songOf = (id: string) => op.songs.find((s) => s.id === id);
  const toggle = (key: string) => setLeft((s) => (s.has(key) ? (s.delete(key), new Set(s)) : new Set(s.add(key))));

  async function add(newSchedule: boolean) {
    if (!plan) return;
    const songs = (when: string) => plan.songs.filter((s) => s.when === when && !left.has(`song:${s.id}`) && songOf(s.id)).map((s): NewScheduleItem => ({ type: "song", songId: s.id, title: songOf(s.id)!.title }));
    const passageItems = passages.filter((p) => p.ok && !left.has(`ref:${p.ref}`)).map((p): NewScheduleItem => ({ type: "scripture", bibleId: bible!.abbrev, passage: p.ref, title: `${p.ref} (${bible!.abbrev})` }));
    if (deck && withSlides) await op.addDocumentSlides(deck);
    const slides: NewScheduleItem[] = deck && withSlides ? [{ type: "presentation", presentationId: deck.id, title: deck.title }] : [];
    // the order of a service: songs to begin, the readings, the sermon, songs to respond and to close
    const items = [...songs("opening"), ...songs("before the sermon"), ...passageItems, ...slides, ...songs("response"), ...songs("closing"), ...plan.songs.filter((s) => !WHEN.includes(s.when) && !left.has(`song:${s.id}`) && songOf(s.id)).map((s): NewScheduleItem => ({ type: "song", songId: s.id, title: songOf(s.id)!.title }))];
    op.applyPlan(title.trim() || plan.title, items, newSchedule);
    onClose();
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal sermon-plan" role="dialog" aria-label="Plan from a sermon" onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}>
        <header>
          <h2>Plan from a sermon</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
        </header>
        {!plan ? (
          <div className="plan-body">
            <p className="muted">
              The Bible references are found here. The sermon's text is then sent to Claude (Anthropic) to suggest slides of its main points and songs from the library that fit. You choose what to keep.
            </p>
            <div className="plan-row">
              <label className="button-like">
                <Upload {...ICON} aria-hidden /> Choose a file…
                <input type="file" hidden aria-label="Sermon file" accept=".docx,.pdf,.txt" onChange={(e) => (e.target.files?.[0] && void readFile(e.target.files[0]), (e.target.value = ""))} />
              </label>
              <span className="muted">{file ? file : "Word, PDF or text, or paste it below"}</span>
              <span className="spacer" />
              {bible && (
                <select aria-label="Bible" value={bible.abbrev} onChange={(e) => setBibleId(e.target.value)}>
                  {bibleIds.map((id) => <option key={id} value={id}>{op.bibles.get(id)!.name}</option>)}
                </select>
              )}
            </div>
            <textarea aria-label="Sermon" className="plan-text" placeholder="The sermon's notes or manuscript" value={text} onChange={(e) => setText(e.target.value)} />
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
        ) : (
          <div className="plan-body plan-result">
            <label className="field">
              <span>Schedule title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            {plan.summary && <p className="muted">{plan.summary}</p>}
            <section aria-label="Passages">
              <h3 className="eyebrow">Passages{bible ? ` · ${bible.name}` : ""}</h3>
              {passages.length ? (
                <ul className="document-list">
                  {passages.map((p) => (
                    <li key={p.ref}>
                      <label className="check">
                        <input type="checkbox" disabled={!p.ok} checked={p.ok && !left.has(`ref:${p.ref}`)} onChange={() => toggle(`ref:${p.ref}`)} />
                        <span className="document-item-title" data-testid="plan-passage">{p.ref}</span>
                        {!p.ok && <span className="muted">not in this Bible</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">None found.</p>}
            </section>
            {deck && (
              <section aria-label="Slides">
                <label className="check eyebrow-check">
                  <input type="checkbox" checked={withSlides} onChange={(e) => setWithSlides(e.target.checked)} /> <span className="eyebrow">Slides for the sermon · {deck.slides.length}</span>
                </label>
                <ol className="document-slides">
                  {presentationSlides(deck).slice(0, 8).map((s, i) => <li key={i}><SlideView slide={s} theme={null} width={168} still /></li>)}
                </ol>
              </section>
            )}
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
          </div>
        )}
        <footer>
          {busy && <span className="muted">Planning… this takes up to a minute.</span>}
          <span className="spacer" />
          {!plan ? (
            <>
              <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="button" className="primary" disabled={busy || !text.trim()} onClick={() => void makePlan()}><Sparkles {...ICON} aria-hidden /> Make a plan</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setPlan(null)}>Back</button>
              <button type="button" onClick={() => void add(false)}>Add to this schedule</button>
              <button type="button" className="primary" onClick={() => void add(true)}>Make a new schedule</button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
