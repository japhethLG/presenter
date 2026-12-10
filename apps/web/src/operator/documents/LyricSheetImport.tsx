// Songs from a lyric sheet: a Word file the choir keeps its lyrics in, chosen
// as such under Songs ("From a lyric sheet…"). Its own import, apart from
// documents shown as pages or made into slides (DocumentImport.tsx): a lyric
// sheet is laid out on purpose, so it is read without AI (core/document.ts).
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { songsFromDocument, type DocParagraph } from "@presenter/core";
import {
  Button,
  Checkbox,
  cn,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  IconButton,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import {
  CHECK,
  DOCUMENT_BODY,
  DOCUMENT_CHECK,
  DOCUMENT_DIALOG,
  DOCUMENT_ITEM_MORE,
  DOCUMENT_ITEM_TITLE,
  DOCUMENT_LIST,
  DOCUMENT_NOTE,
  FORM_ERROR,
} from "./classes.ts";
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
    <Dialog
      backdrop={{ onMouseDown: (e) => e.target === e.currentTarget && !busy && onDone() }}
      className={DOCUMENT_DIALOG}
      aria-label={`Songs from ${doc.name}`}
      onKeyDown={(e) => e.key === "Escape" && !busy && onDone()}
    >
      <DialogHeader>
        <DialogTitle>Songs from {doc.name}</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" autoFocus onClick={onDone} disabled={busy} />
      </DialogHeader>
      {!read ? (
        <p className={cn(TEXT.muted, DOCUMENT_NOTE)}>Reading the lyric sheet…</p>
      ) : "error" in read ? (
        <p className={cn(FORM_ERROR, DOCUMENT_NOTE)} role="alert">
          This file can't be read: {read.error}
        </p>
      ) : (
        <div className={DOCUMENT_BODY}>
          <p className={TEXT.muted}>
            A bold line or a heading starts a song and is its title. Lines like "Verse 1" or
            "Chorus" start a part; a blank line starts the next slide.
          </p>
          <ul className={DOCUMENT_LIST}>
            {songs.map((s) => (
              <li key={s.title}>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
                <label className={cn(CHECK, DOCUMENT_CHECK)}>
                  <Checkbox checked={!left.has(s.title)} onChange={() => toggle(s.title)} />
                  <span data-slot="document-item-title" className={DOCUMENT_ITEM_TITLE}>
                    {s.title}
                  </span>
                  <span className={DOCUMENT_ITEM_MORE}>
                    {s.sections.length} {s.sections.length === 1 ? "slide" : "slides"} ·{" "}
                    {s.sections[0]?.lines[0]}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {!songs.length && <p className={TEXT.muted}>No songs found in it.</p>}
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
          <label className={CHECK}>
            <Checkbox checked={collection} onChange={(e) => setCollection(e.target.checked)} /> Put
            them in a new collection, "{title}"
          </label>
        </div>
      )}
      <DialogFooter>
        {busy && <span className={TEXT.muted}>Adding…</span>}
        <Spacer />
        <Button type="button" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={busy || !kept.length}
          onClick={() => void add()}
        >
          Add {kept.length} {kept.length === 1 ? "song" : "songs"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
