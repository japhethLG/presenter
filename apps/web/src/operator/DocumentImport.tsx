// A Word or PDF document, imported: the operator says what it is, sees what
// it will make, and adds it. Songs (a lyric sheet), slides (sermon notes, or a
// PDF page by page), or the Bible passages it names, for the schedule.
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { findReferences, presentationSlides, slidesFromDocument, songsFromDocument, type DocParagraph, type NewScheduleItem } from "@ewport/core";
import { SlideView } from "../SlideView.tsx";
import { IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

type Choice = "songs" | "slides" | "pages" | "passages";
const CHOICES: Record<Choice, string> = { songs: "Songs", slides: "Slides", pages: "Slides (each page)", passages: "Bible passages" };

export function DocumentImport({ op, doc, onDone }: { op: Operator; doc: { name: string; bytes: ArrayBuffer }; onDone(): void }) {
  const isPdf = /\.pdf$/i.test(doc.name);
  const title = doc.name.replace(/\.(docx|pdf)$/i, "");
  const [read, setRead] = useState<{ paragraphs: DocParagraph[]; pages?: number } | { error: string } | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void import("../documents.ts")
      .then((d) => (isPdf ? d.readPdf(doc.bytes) : d.readDocx(doc.bytes).then((paragraphs) => ({ paragraphs }))))
      .then(setRead, (e: Error) => setRead({ error: e.message }));
  }, [doc, isPdf]);

  const paragraphs = read && "paragraphs" in read ? read.paragraphs : [];
  const songs = useMemo(() => songsFromDocument(paragraphs, title), [paragraphs, title]);
  const deck = useMemo(() => slidesFromDocument(paragraphs, `docx:${doc.name}`, title), [paragraphs, doc.name, title]);
  const bibleIds = [...op.bibles.keys()];
  const [bibleId, setBibleId] = useState(bibleIds[0] ?? "");
  const bible = op.bibles.get(bibleId) ?? op.bibles.get(bibleIds[0] ?? "");
  const refs = useMemo(() => (bible ? findReferences(paragraphs.map((p) => p.text).join("\n"), bible.books) : []), [paragraphs, bible]);
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [collection, setCollection] = useState(true);

  const choices: Choice[] = isPdf ? ["pages", "passages"] : ["songs", "slides", "passages"];
  // a first guess: a lyric sheet has titled songs with labels; a PDF is shown page by page
  const guess: Choice = isPdf ? "pages" : songs.length > 1 || songs.some((s) => s.sections.some((x) => x.label)) ? "songs" : "slides";
  const chosen = choice ?? guess;
  const keep = <T,>(list: T[], key: (t: T) => string) => list.filter((t) => !left.has(key(t)));
  const toggle = (key: string) => setLeft((s) => (s.has(key) ? (s.delete(key), new Set(s)) : new Set(s.add(key))));

  async function add() {
    setBusy(true);
    try {
      if (chosen === "songs") await op.addDocumentSongs(keep(songs, (s) => `song:${s.title}`), collection ? title : undefined);
      else if (chosen === "slides") await op.addDocumentSlides(deck);
      else if (chosen === "pages") await op.addPdfPages(doc.name, doc.bytes);
      else if (bible) {
        const items = keep(refs, (r) => `ref:${r}`).map((r): NewScheduleItem => ({ type: "scripture", bibleId: bible.abbrev, passage: r, title: `${r} (${bible.abbrev})` }));
        op.addAllToSchedule(items);
        op.setStatus(`Added ${items.length} ${items.length === 1 ? "passage" : "passages"} from ${doc.name} to the schedule`);
      }
      onDone();
    } catch (e) {
      op.setStatus(`${doc.name}: ${(e as Error).message}`, "error");
      setBusy(false);
    }
  }

  const count = chosen === "songs" ? keep(songs, (s) => `song:${s.title}`).length : chosen === "passages" ? keep(refs, (r) => `ref:${r}`).length : 1;
  const action =
    chosen === "songs" ? `Add ${count} ${count === 1 ? "song" : "songs"}`
    : chosen === "passages" ? `Add ${count} ${count === 1 ? "passage" : "passages"} to the schedule`
    : "Add the presentation";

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
                  <button key={c} type="button" role="radio" aria-checked={chosen === c} onClick={() => setChoice(c)}>{CHOICES[c]}</button>
                ))}
              </div>
            </div>
            <div className="document-body">
              {chosen === "songs" && (
                <>
                  <p className="muted">A bold line or a heading starts a song and is its title. Lines like "Verse 1" or "Chorus" start a part; a blank line starts the next slide.</p>
                  <ul className="document-list">
                    {songs.map((s) => (
                      <li key={s.title}>
                        <label className="check">
                          <input type="checkbox" checked={!left.has(`song:${s.title}`)} onChange={() => toggle(`song:${s.title}`)} />
                          <span className="document-item-title">{s.title}</span>
                          <span className="muted">{s.sections.length} {s.sections.length === 1 ? "slide" : "slides"} · {s.sections[0]?.lines[0]}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {!songs.length && <p className="muted">No songs found in it.</p>}
                  <label className="check"><input type="checkbox" checked={collection} onChange={(e) => setCollection(e.target.checked)} /> Put them in a new collection, "{title}"</label>
                </>
              )}
              {chosen === "slides" && (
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
              {chosen === "pages" && (
                <p className="muted">
                  Each of its {"pages" in read ? read.pages : ""} pages becomes a slide, as a picture, in a presentation called "{title}". The pictures are drawn when you add it.
                </p>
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
                            <input type="checkbox" checked={!left.has(`ref:${r}`)} onChange={() => toggle(`ref:${r}`)} />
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
            </div>
          </>
        )}
        <footer>
          {busy && <span className="muted">Adding…</span>}
          <span className="spacer" />
          <button type="button" onClick={onDone} disabled={busy}>Cancel</button>
          <button type="button" className="primary" disabled={busy || !read || "error" in read || count === 0 || (chosen === "passages" && !bible)} onClick={() => void add()}>{action}</button>
        </footer>
      </div>
    </div>
  );
}
