// Songs from a lyric sheet: a Word file the choir keeps its lyrics in, chosen
// as such under Songs ("From a lyric sheet…"). Its own import, apart from
// documents shown as pages or made into slides (DocumentImport.tsx): a lyric
// sheet is laid out on purpose, so it is read without AI (core/document.ts).
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { songsFromDocument, type DocParagraph } from "@ewport/core";
import { IconButton } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

export function LyricSheetImport({
  doc,
  onDone,
}: {
  doc: { name: string; bytes: ArrayBuffer };
  onDone(): void;
}) {
  const op = useOperatorContext();
  const title = doc.name.replace(/\.docx$/i, "");
  const [read, setRead] = useState<DocParagraph[] | { error: string } | null>(null);
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [collection, setCollection] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!/\.docx$/i.test(doc.name))
      return setRead({ error: "a lyric sheet is a Word file (.docx)" });
    void import("../../shared/data/documents.ts")
      .then((d) => d.readDocx(doc.bytes))
      .then(setRead, (e: Error) => setRead({ error: e.message }));
  }, [doc]);

  const songs = useMemo(
    () => (Array.isArray(read) ? songsFromDocument(read, title) : []),
    [read, title],
  );
  const kept = songs.filter((s) => !left.has(s.title));
  const toggle = (key: string) =>
    setLeft((s) => {
      if (s.has(key)) {
        s.delete(key);
        return new Set(s);
      }
      return new Set(s.add(key));
    });

  async function add() {
    setBusy(true);
    try {
      await op.addDocumentSongs(kept, collection ? title : undefined);
      onDone();
    } catch (e) {
      op.setStatus(`${doc.name}: ${(e as Error).message}`, "error");
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onDone()}
    >
      <div
        className="modal document-import"
        role="dialog"
        aria-label={`Songs from ${doc.name}`}
        onKeyDown={(e) => e.key === "Escape" && !busy && onDone()}
      >
        <header>
          <h2>Songs from {doc.name}</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" autoFocus onClick={onDone} disabled={busy} />
        </header>
        {!read ? (
          <p className="document-note muted">Reading the lyric sheet…</p>
        ) : "error" in read ? (
          <p className="document-note form-error" role="alert">
            This file can't be read: {read.error}
          </p>
        ) : (
          <div className="document-body">
            <p className="muted">
              A bold line or a heading starts a song and is its title. Lines like "Verse 1" or
              "Chorus" start a part; a blank line starts the next slide.
            </p>
            <ul className="document-list">
              {songs.map((s) => (
                <li key={s.title}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!left.has(s.title)}
                      onChange={() => toggle(s.title)}
                    />
                    <span className="document-item-title">{s.title}</span>
                    <span className="muted">
                      {s.sections.length} {s.sections.length === 1 ? "slide" : "slides"} ·{" "}
                      {s.sections[0]?.lines[0]}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {!songs.length && <p className="muted">No songs found in it.</p>}
            <label className="check">
              <input
                type="checkbox"
                checked={collection}
                onChange={(e) => setCollection(e.target.checked)}
              />{" "}
              Put them in a new collection, "{title}"
            </label>
          </div>
        )}
        <footer>
          {busy && <span className="muted">Adding…</span>}
          <span className="spacer" />
          <button type="button" onClick={onDone} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || !kept.length}
            onClick={() => void add()}
          >
            Add {kept.length} {kept.length === 1 ? "song" : "songs"}
          </button>
        </footer>
      </div>
    </div>
  );
}
