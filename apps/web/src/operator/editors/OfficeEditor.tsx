// A file edited in LibreOffice's own Impress or Writer, here in the browser
// (src/office/main.ts with ?edit): a deck's PowerPoint file, the Word or
// PowerPoint document a presentation's pages show, or a slide template's
// file. Save keeps the file, and what it is made into is made from it again
// (useDialogs' EditingFile save). LibreOffice's own Save (Ctrl+S too) is
// this Save.
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { OfficeReply, OfficeRequest } from "../../office/main.ts";
import {
  Button,
  cn,
  Dialog,
  DialogHeader,
  DialogTitle,
  IconButton,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import { FORM_ERROR } from "../documents/classes.ts";

/** What the header says (the file, how it is going), ending in "…" when the header is full. */
const NOTE = "text-sm whitespace-nowrap overflow-hidden text-ellipsis min-w-0";
const MUTED = cn(TEXT.muted, NOTE);
import type { EditingFile } from "../state/useOperator.ts";

/** How long LibreOffice takes to draw a document it has opened (about a second here, on a laptop), with room to spare. */
const OPENING_MS = 1500;

export function OfficeEditor({
  title,
  name,
  bytes,
  isNew,
  pdf = false,
  save: keep,
  onClose,
}: EditingFile & { onClose(): void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<
    "starting" | "opening" | "open" | "saving" | { error: string }
  >("starting");
  const id = useRef(Date.now());
  // what LibreOffice asks for can come twice before the state shows it saving
  const ready = useRef(false);
  ready.current = state === "open";
  const save = () => {
    if (!ready.current) return;
    ready.current = false;
    setState("saving");
    frame.current?.contentWindow?.postMessage(
      { type: "save", id: id.current, pdf } satisfies OfficeRequest,
      location.origin,
    );
  };
  const saveAsked = useRef(save);
  saveAsked.current = save;

  // the hidden LibreOffice that draws files, if it is idle: not two at once
  useEffect(
    () => void import("../../shared/data/documents.ts").then((d) => d.closeIdleOffice()),
    [],
  );

  useEffect(() => {
    const listen = (e: MessageEvent<OfficeReply>) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== location.origin) return;
      const m = e.data;
      if (m.type === "office" && m.state === "unsupported")
        setState({ error: "This browser can't run LibreOffice: use Chrome or Edge." });
      else if (m.type === "office" && m.state === "ready") {
        const file = bytes.slice(0);
        frame.current.contentWindow!.postMessage(
          { type: "open", id: id.current, name, bytes: file } satisfies OfficeRequest,
          location.origin,
          [file],
        );
      } else if (m.type === "opened") {
        // LibreOffice draws the document's window a moment after it has it open: till then, its Start Center
        setState("opening");
        window.setTimeout(() => {
          setState((s) => (s === "opening" ? "open" : s));
          frame.current?.focus();
        }, OPENING_MS);
      } else if (m.type === "failed") setState({ error: m.message });
      else if (m.type === "save-asked") saveAsked.current();
      else if (m.type === "saved")
        void keep(m.file, m.pdf).then(onClose, (err: Error) => setState({ error: err.message }));
    };
    addEventListener("message", listen);
    return () => removeEventListener("message", listen);
  }, [keep, name, bytes, onClose]);

  const close = () =>
    (state !== "open" ||
      confirm(
        isNew ? `Close without keeping "${title}"?` : `Close ${name} without saving the changes?`,
      )) &&
    onClose();
  const busy = state === "starting" || state === "opening" || state === "saving";

  return (
    <Dialog
      data-slot="office-editor"
      className="w-[calc(100vw_-_32px)] h-[calc(100vh_-_32px)] max-w-none max-h-none"
      aria-label={`Edit ${name}`}
    >
      <DialogHeader className="gap-2.5">
        <DialogTitle>{title}</DialogTitle>
        <span className={MUTED}>{name}, in LibreOffice</span>
        <Spacer />
        {state === "starting" && (
          <span className={MUTED}>
            Starting LibreOffice… (the first time, it downloads about 50 MB)
          </span>
        )}
        {state === "opening" && <span className={MUTED}>Opening {name}…</span>}
        {state === "saving" && (
          <span className={MUTED}>{pdf ? "Saving, and drawing it again…" : "Saving…"}</span>
        )}
        {typeof state === "object" && (
          <span className={cn(FORM_ERROR, NOTE)} role="alert">
            {state.error}
          </span>
        )}
        <Button type="button" onClick={close} disabled={state === "saving"}>
          Cancel
        </Button>
        <Button type="button" variant="primary" onClick={save} disabled={state !== "open"}>
          Save
        </Button>
        <IconButton icon={X} label="Close" onClick={close} disabled={state === "saving"} />
      </DialogHeader>
      {/* hidden till LibreOffice has drawn the document: till then, its Start Center */}
      <iframe
        ref={frame}
        className="flex-1 min-h-0 w-full border-0 border-none border-current bg-[#2a2b2f] data-[state=loading]:invisible"
        data-state={busy ? "loading" : undefined}
        title="LibreOffice"
        src={new URL("office.html?edit", document.baseURI).href}
      />
    </Dialog>
  );
}
