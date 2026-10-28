// A Word, PDF or PowerPoint file, imported: the operator says what to make of
// it, sees what it will make, and adds it. Pages (the document as it is, each
// page a picture), slides, or the Bible passages it names, for the schedule.
// Songs from a lyric sheet are a separate import (LyricSheetImport.tsx).
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { findReferences, presentationSlides, slidesFromDocument, type DocParagraph, type NewScheduleItem } from "@ewport/core";
import { SlideView } from "../SlideView.tsx";
import { IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

type Choice = "pages" | "slides" | "passages";

export function DocumentImport({ op, doc, onDone }: { op: Operator; doc: { name: string; bytes: ArrayBuffer }; onDone(): void }) {
  const kind = /\.pdf$/i.test(doc.name) ? "pdf" : /\.pptx$/i.test(doc.name) ? "pptx" : "docx";
  const title = doc.name.replace(/\.(docx|pdf|pptx)$/i, "");
  const [read, setRead] = useState<{ paragraphs: DocParagraph[]; pages?: number } | { error: string } | null>(kind === "pptx" ? { paragraphs: [] } : null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (kind === "pptx") return;
    void import("../documents.ts")
      .then((d) => (kind === "pdf" ? d.readPdf(doc.bytes) : d.readDocx(doc.bytes).then((paragraphs) => ({ paragraphs }))))
      .then(setRead, (e: Error) => setRead({ error: e.message }));
  }, [doc, kind]);

  const paragraphs = read && "paragraphs" in read ? read.paragraphs : [];
  const deck = useMemo(() => slidesFromDocument(paragraphs, `docx:${doc.name}`, title), [paragraphs, doc.name, title]);
  const bibleIds = [...op.bibles.keys()];
  const [bibleId, setBibleId] = useState(bibleIds[0] ?? "");
  const bible = op.bibles.get(bibleId) ?? op.bibles.get(bibleIds[0] ?? "");
  const refs = useMemo(() => (bible ? findReferences(paragraphs.map((p) => p.text).join("\n"), bible.books) : []), [paragraphs, bible]);
  const [left, setLeft] = useState<Set<string>>(new Set());

  const choices: Choice[] = kind === "pptx" ? ["slides", "pages"] : kind === "pdf" ? ["pages", "passages"] : ["pages", "slides", "passages"];
  const label: Record<Choice, string> = { pages: "Pages, as they are", slides: kind === "pptx" ? "Slides to edit" : "Slides", passages: "Bible passages" };
  const chosen = choice ?? choices[0]!;
  const kept = refs.filter((r) => !left.has(r));
  const toggle = (key: string) => setLeft((s) => (s.has(key) ? (s.delete(key), new Set(s)) : new Set(s.add(key))));
  // the original is worth keeping with what is made from the file itself, not with a list of passages
  const keepable = chosen === "pages" || (chosen === "slides" && kind === "pptx");

  async function add() {
    setBusy(true);
    try {
      if (chosen === "pages") await op.addPages(doc.name, doc.bytes, keep);
      else if (chosen === "slides" && kind === "pptx") await op.addPptxSlides(doc.name, doc.bytes, keep);
      else if (chosen === "slides") await op.addDocumentSlides(deck);
      else if (bible) {
        const items = kept.map((r): NewScheduleItem => ({ type: "scripture", bibleId: bible.abbrev, passage: r, title: `${r} (${bible.abbrev})` }));
        op.addAllToSchedule(items);
        op.setStatus(`Added ${items.length} ${items.length === 1 ? "passage" : "passages"} from ${doc.name} to the schedule`);
      }
      onDone();
    } catch (e) {
      op.setStatus(`${doc.name}: ${(e as Error).message}`, "error");
      setBusy(false);
    }
  }

  const action = chosen === "passages" ? `Add ${kept.length} ${kept.length === 1 ? "passage" : "passages"} to the schedule` : "Add the presentation";

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onDone()}>
      <div className="modal document-import" role="dialog" aria-label={`Import ${doc.name}`} onKeyDown={(e) => e.key === "Escape" && !busy && onDone()}>
        <header>
          <h2>Import {doc.name}</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" autoFocus onClick={onDone} disabled={busy} />
        </header>
        {!read ? (
          <p className="document-note muted">Reading the document…</p>
        ) : "error" in read ? (
          <p className="document-note form-error" role="alert">This file can't be read: {read.error}</p>
        ) : (
          <>
            <div className="document-choice">
              <span className="muted">Import it as</span>
              <div className="segmented" role="radiogroup" aria-label="Import it as">
                {choices.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={chosen === c} onClick={() => setChoice(c)}>{label[c]}</button>
                ))}
              </div>
            </div>
            <div className="document-body">
              {chosen === "pages" && (
                <p className="muted">
                  {kind === "pdf" ? `Each of its ${"pages" in read ? read.pages : ""} pages` : "Each of its pages"} becomes a slide, exactly as it looks, in a presentation called "{title}". A
                  portrait page fills the screen's width: scroll and zoom it under Live.
                  {kind !== "pdf" && " LibreOffice draws it, here in the browser; the first time, it downloads about 60 MB."}
                </p>
              )}
              {chosen === "slides" && kind === "pptx" && (
                <p className="muted">
                  Its slides, with their text, pictures and backgrounds, as a presentation called "{title}". Charts, tables and SmartArt aren't
                  kept: import it as pages to show them exactly.
                </p>
              )}
              {chosen === "slides" && kind !== "pptx" && (
                <>
                  <p className="muted">A slide for each heading and paragraph, as a presentation called "{title}".</p>
                  <ol className="document-slides">
                    {presentationSlides(deck).slice(0, 12).map((s, i) => (
                      <li key={i}><SlideView slide={s} theme={null} width={168} still /></li>
                    ))}
                  </ol>
                  <p className="muted">{deck.slides.length} {deck.slides.length === 1 ? "slide" : "slides"}{deck.slides.length > 12 ? ", the first 12 shown" : ""}.</p>
                </>
              )}
              {chosen === "passages" && (
                bible ? (
                  <>
                    <div className="document-choice">
                      <span className="muted">From</span>
                      <select aria-label="Bible" value={bible.abbrev} onChange={(e) => setBibleId(e.target.value)}>
                        {bibleIds.map((id) => <option key={id} value={id}>{op.bibles.get(id)!.name}</option>)}
                      </select>
                    </div>
                    <ul className="document-list">
                      {refs.map((r) => (
                        <li key={r}>
                          <label className="check">
                            <input type="checkbox" checked={!left.has(r)} onChange={() => toggle(r)} />
                            <span className="document-item-title" data-testid="found-reference">{r}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    {!refs.length && <p className="muted">No Bible references found in it.</p>}
                  </>
                ) : (
                  <p className="muted">There are no Bibles in the library yet: import one first.</p>
                )
              )}
              {keepable && (
                <label className="check">
                  <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep the original file with it, to download again
                </label>
              )}
            </div>
          </>
        )}
        <footer>
          {busy && <span className="muted">Adding…</span>}
          <span className="spacer" />
          <button type="button" onClick={onDone} disabled={busy}>Cancel</button>
          <button type="button" className="primary" disabled={busy || !read || "error" in read || (chosen === "passages" && (!bible || kept.length === 0))} onClick={() => void add()}>{action}</button>
        </footer>
      </div>
    </div>
  );
}
