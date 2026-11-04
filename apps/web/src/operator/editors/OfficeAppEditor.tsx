// A file edited in PowerPoint or Word itself, through the companion
// (companion.ts, apps/companion/editing.js), when it can on this computer; else
// in LibreOffice here in the browser (OfficeEditor.tsx). The app opens in
// front with the file; each save there comes back and is kept, as
// LibreOffice's Save is (useDialogs' EditingFile save), with a PDF the app
// exports of it when one is needed. Done closes it there.
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { CompanionConnection, companionStatus } from "../../shared/platform/companion.ts";
import { OfficeEditor } from "./OfficeEditor.tsx";
import {
  Button,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  IconButton,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import { FORM_ERROR } from "../documents/classes.ts";
import type { EditingFile } from "../state/useOperator.ts";

type Props = EditingFile & { onClose(): void };

/** The Office app for a file, by its kind. */
const appOf = (name: string) => (/\.docx$/i.test(name) ? "Word" : "PowerPoint");

/** Office's own app when the companion can open the file there; else LibreOffice. */
export function FileEditor(props: Props) {
  const [where, setWhere] = useState<"checking" | "office" | "libreoffice">("checking");
  useEffect(() => {
    const kind = /\.docx$/i.test(props.name) ? "docx" : "pptx";
    void companionStatus(800).then((s) => setWhere(s?.editing?.[kind] ? "office" : "libreoffice"));
  }, [props.name]);
  if (where === "checking") return null;
  return where === "office" ? <OfficeAppEditor {...props} /> : <OfficeEditor {...props} />;
}

function OfficeAppEditor({ title, name, bytes, isNew, pdf = false, save: keep, onClose }: Props) {
  const app = appOf(name);
  const [state, setState] = useState<"opening" | "open" | "saving" | "closing" | { error: string }>(
    "opening",
  );
  const [saved, setSaved] = useState<Date | null>(null);
  const companion = useRef<CompanionConnection | null>(null);
  const doc = useRef<string | undefined>(undefined);
  /** Saves kept one after another; closing waits for them. */
  const keeping = useRef<Promise<unknown>>(Promise.resolve());
  const done = useRef(onClose);
  done.current = () => void keeping.current.then(onClose);

  useEffect(() => {
    let gone = false;
    void (async () => {
      const c = await CompanionConnection.open();
      if (gone) return c.close();
      companion.current = c;
      c.onEvent = (e) => {
        if (e.doc !== doc.current) return;
        if (e.event === "closed") return done.current();
        if (!e.file) return;
        const [file, made] = [
          e.file.slice().buffer,
          e.pdf ? e.pdf.slice().buffer : new ArrayBuffer(0),
        ];
        setState("saving");
        keeping.current = keeping.current.then(() =>
          keep(file, made, app).then(
            () => {
              setSaved(new Date());
              setState((s) => (s === "saving" ? "open" : s));
            },
            (err: Error) => setState({ error: err.message }),
          ),
        );
      };
      doc.current = (await c.send({ cmd: "edit", name, pdf }, new Uint8Array(bytes))).doc;
      setState("open");
    })().catch((e: Error) => !gone && setState({ error: `${app} couldn't open it: ${e.message}` }));
    return () => {
      gone = true;
      companion.current?.close();
    };
  }, [app, bytes, keep, name, pdf]);

  /** Closed in the app, which asks about changes not saved yet. */
  const finish = () => {
    if (!companion.current || !doc.current) return onClose();
    setState("closing");
    void companion.current
      .send({ cmd: "done", doc: doc.current })
      .then(done.current, (e: Error) => setState({ error: e.message }));
  };

  return (
    <Dialog className="w-[min(520px,calc(100vw_-_32px))]" aria-label={`Edit ${name}`}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" onClick={finish} disabled={state === "closing"} />
      </DialogHeader>
      <div className="py-3.5 px-4 flex flex-col gap-2">
        <p>
          <strong>{name}</strong> is open in {app}. Save it there (
          {navigator.platform.toLowerCase().includes("mac") ? "⌘S" : "Ctrl+S"}) and the changes come
          here
          {isNew ? `: it is added to the library when first saved` : ""}.
        </p>
        <p className={TEXT.muted} role="status" data-testid="office-app-state">
          {state === "opening" && `Opening it in ${app}…`}
          {state === "open" &&
            (saved
              ? `Saved at ${saved.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}.`
              : `Not saved yet.`)}
          {state === "saving" &&
            (pdf ? "Saved there: keeping it, and drawing it again…" : "Saved there: keeping it…")}
          {state === "closing" && `Closing it in ${app}…`}
        </p>
        {typeof state === "object" && (
          <p className={FORM_ERROR} role="alert">
            {state.error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Spacer />
        <Button
          type="button"
          variant="primary"
          onClick={finish}
          disabled={state === "closing" || state === "saving"}
        >
          Done
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
