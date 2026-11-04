// A file edited in LibreOffice's own Impress or Writer, here in the browser
// (src/office/main.ts with ?edit): a deck's PowerPoint file, the Word or
// PowerPoint document a presentation's pages show, or a slide template's
// file. Save keeps the file, and what it is made into is made from it again
// (useOperator's EditingFile save). LibreOffice's own Save (Ctrl+S too) is
// this Save.
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { OfficeReply, OfficeRequest } from "../../office/main.ts";
import { IconButton } from "../../shared/ui/index.ts";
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
    <div className="modal-backdrop office-editor-backdrop">
      <div className="modal office-editor" role="dialog" aria-label={`Edit ${name}`}>
        <header>
          <h2>{title}</h2>
          <span className="muted">{name}, in LibreOffice</span>
          <span className="spacer" />
          {state === "starting" && (
            <span className="muted">
              Starting LibreOffice… (the first time, it downloads about 50 MB)
            </span>
          )}
          {state === "opening" && <span className="muted">Opening {name}…</span>}
          {state === "saving" && (
            <span className="muted">{pdf ? "Saving, and drawing it again…" : "Saving…"}</span>
          )}
          {typeof state === "object" && (
            <span className="form-error" role="alert">
              {state.error}
            </span>
          )}
          <button type="button" onClick={close} disabled={state === "saving"}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={save} disabled={state !== "open"}>
            Save
          </button>
          <IconButton icon={X} label="Close" onClick={close} disabled={state === "saving"} />
        </header>
        <iframe
          ref={frame}
          className={busy ? "loading" : undefined}
          title="LibreOffice"
          src={new URL("office.html?edit", document.baseURI).href}
        />
      </div>
    </div>
  );
}
