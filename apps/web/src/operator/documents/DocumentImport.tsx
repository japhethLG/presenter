// A Word, PDF or PowerPoint file, imported: the operator says what to make of
// it. A PowerPoint file is its slides, as LibreOffice draws them, the file kept
// to edit in LibreOffice. A Word or PDF file is pages (the document as it is,
// each page a picture), or slides and verses chosen by AI (DocumentSlides.tsx),
// in the document's own words.
// Songs from a lyric sheet are a separate import (LyricSheetImport.tsx).
import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import {
  Button,
  Checkbox,
  cn,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ICON,
  IconButton,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import {
  CHECK,
  DOCUMENT_BODY,
  DOCUMENT_DIALOG,
  DOCUMENT_NOTE,
  FORM_ERROR,
  SEGMENT,
  SEGMENTED,
} from "./classes.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

type Choice = "pages" | "slides" | "ai";

export function DocumentImport({
  doc,
  onDone,
}: {
  doc: { name: string; bytes: ArrayBuffer };
  onDone(): void;
}) {
  const op = useOperatorContext();
  const kind = /\.pdf$/i.test(doc.name) ? "pdf" : /\.pptx$/i.test(doc.name) ? "pptx" : "docx";
  const title = doc.name.replace(/\.(docx|pdf|pptx)$/i, "");
  // a PDF's pages are counted, to say how many slides it makes; a Word file is checked that it opens
  const [read, setRead] = useState<{ pages?: number } | { error: string } | null>(
    kind === "pptx" ? {} : null,
  );
  const [choice, setChoice] = useState<Choice | null>(null);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (kind === "pptx") return;
    void import("../../shared/data/documents.ts")
      .then((d) =>
        kind === "pdf"
          ? d.readPdf(doc.bytes).then(({ pages }) => ({ pages }))
          : d.readDocx(doc.bytes).then(() => ({})),
      )
      .then(setRead, (e: Error) => setRead({ error: e.message }));
  }, [doc, kind]);

  const choices: Choice[] = kind === "pptx" ? ["slides"] : ["pages", "ai"];
  const label: Record<Choice, string> = {
    pages: "Pages, as they are",
    slides: "Slides to edit",
    ai: "Slides and verses (AI)",
  };
  const chosen = choice ?? choices[0]!;

  async function add() {
    setBusy(true);
    try {
      if (chosen === "ai") op.setAiDocument({ doc });
      else if (chosen === "pages") await op.addPages(doc.name, doc.bytes, keep);
      else await op.addPptxSlides(doc.name, doc.bytes);
      onDone();
    } catch (e) {
      op.setStatus(`${doc.name}: ${(e as Error).message}`, "error");
      setBusy(false);
    }
  }

  const action =
    chosen === "ai" ? (
      <>
        <Sparkles {...ICON} aria-hidden /> Continue
      </>
    ) : (
      "Add the presentation"
    );

  return (
    <Dialog
      backdrop={{ onMouseDown: (e) => e.target === e.currentTarget && !busy && onDone() }}
      className={DOCUMENT_DIALOG}
      aria-label={`Import ${doc.name}`}
      onKeyDown={(e) => e.key === "Escape" && !busy && onDone()}
    >
      <DialogHeader>
        <DialogTitle>Import {doc.name}</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" autoFocus onClick={onDone} disabled={busy} />
      </DialogHeader>
      {!read ? (
        <p className={cn(TEXT.muted, DOCUMENT_NOTE)}>Reading the document…</p>
      ) : "error" in read ? (
        <p className={cn(FORM_ERROR, DOCUMENT_NOTE)} role="alert">
          This file can't be read: {read.error}
        </p>
      ) : (
        <>
          {choices.length > 1 && (
            <div className="flex items-center gap-2.5 pt-3 px-4 pb-0">
              <span className={TEXT.muted}>Import it as</span>
              <div className={SEGMENTED} role="radiogroup" aria-label="Import it as">
                {choices.map((c) => (
                  <Button
                    key={c}
                    type="button"
                    className={SEGMENT}
                    role="radio"
                    aria-checked={chosen === c}
                    onClick={() => setChoice(c)}
                  >
                    {label[c]}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div className={DOCUMENT_BODY}>
            {chosen === "pages" && (
              <p className={TEXT.muted}>
                {kind === "pdf"
                  ? `Each of its ${"pages" in read ? read.pages : ""} pages`
                  : "Each of its pages"}{" "}
                becomes a slide, exactly as it looks, in a presentation called "{title}". A portrait
                page fills the screen's width: scroll and zoom it under Live.
                {kind !== "pdf" &&
                  " LibreOffice draws it, here in the browser; the first time, it downloads about 60 MB."}
              </p>
            )}
            {chosen === "slides" && kind === "pptx" && (
              <p className={TEXT.muted}>
                Its slides, exactly as they look, as a presentation called "{title}", to edit in
                LibreOffice. LibreOffice draws them, here in the browser (the first time, it
                downloads about 60 MB); until then, and where it can't run, the app draws them,
                without charts, tables or SmartArt.
              </p>
            )}
            {chosen === "ai" && (
              <p className={TEXT.muted}>
                Claude (Anthropic) chooses which of its sentences go on each slide, in its own
                words, finds the Bible passages it uses for the schedule, and, for a sermon,
                suggests songs. You see them all before anything is added.
              </p>
            )}
            {chosen === "pages" && (
              // biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput)
              <label className={CHECK}>
                <Checkbox checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep the
                original file with it, to edit, download, or make slides and verses from later
              </label>
            )}
          </div>
        </>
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
          disabled={busy || !read || "error" in read}
          onClick={() => void add()}
        >
          {action}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
