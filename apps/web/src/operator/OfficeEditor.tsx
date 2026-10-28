// A kept original (a Word or PowerPoint file a presentation was made from),
// edited in LibreOffice's own Writer or Impress, here in the browser
// (src/office/main.ts with ?edit). Save keeps the edited file, and the
// presentation is made from it again: its pages drawn again, or a PowerPoint
// deck's slides read again. LibreOffice's own Save (Ctrl+S too) is this Save.
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Presentation } from "@ewport/core";
import type { OfficeReply, OfficeRequest } from "../office/main.ts";
import { IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

export function OfficeEditor({ op, presentation, original, onClose }: { op: Operator; presentation: Presentation; original: { name: string; bytes: ArrayBuffer }; onClose(): void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"starting" | "open" | "saving" | { error: string }>("starting");
  const id = useRef(Date.now());
  // what LibreOffice asks for can come twice before the state shows it saving
  const ready = useRef(false);
  ready.current = state === "open";
  const save = () => {
    if (!ready.current) return;
    ready.current = false;
    setState("saving");
    frame.current?.contentWindow?.postMessage({ type: "save", id: id.current } satisfies OfficeRequest, location.origin);
  };
  const saveAsked = useRef(save);
  saveAsked.current = save;

  useEffect(() => {
    const listen = (e: MessageEvent<OfficeReply>) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== location.origin) return;
      const m = e.data;
      if (m.type === "office" && m.state === "unsupported") setState({ error: "This browser can't run LibreOffice: use Chrome or Edge." });
      else if (m.type === "office" && m.state === "ready") {
        const bytes = original.bytes.slice(0);
        frame.current.contentWindow!.postMessage({ type: "open", id: id.current, name: original.name, bytes } satisfies OfficeRequest, location.origin, [bytes]);
      } else if (m.type === "opened") {
        setState("open");
        frame.current.focus();
      } else if (m.type === "failed") setState({ error: m.message });
      else if (m.type === "save-asked") saveAsked.current();
      else if (m.type === "saved")
        void op.saveEditedOriginal(presentation, original.name, m.file, m.pdf).then(onClose, (err: Error) => setState({ error: err.message }));
    };
    addEventListener("message", listen);
    return () => removeEventListener("message", listen);
  }, [op, presentation, original, onClose]);

  const close = () => (state !== "open" || confirm(`Close ${original.name} without saving the changes?`)) && onClose();
  const busy = state === "starting" || state === "saving";

  return (
    <div className="modal-backdrop office-editor-backdrop">
      <div className="modal office-editor" role="dialog" aria-label={`Edit ${original.name}`}>
        <header>
          <h2>{original.name}</h2>
          <span className="muted">in LibreOffice</span>
          <span className="spacer" />
          {state === "starting" && <span className="muted">Starting LibreOffice… (the first time, it downloads about 60 MB)</span>}
          {state === "saving" && <span className="muted">Saving, and drawing the pages again…</span>}
          {typeof state === "object" && <span className="form-error" role="alert">{state.error}</span>}
          <button type="button" onClick={close} disabled={state === "saving"}>Cancel</button>
          <button type="button" className="primary" onClick={save} disabled={state !== "open"}>Save</button>
          <IconButton icon={X} label="Close" onClick={close} disabled={state === "saving"} />
        </header>
        <iframe ref={frame} className={busy ? "loading" : undefined} title="LibreOffice" src={new URL("office.html?edit", document.baseURI).href} />
      </div>
    </div>
  );
}
