// LibreOffice for the browser (ZetaOffice's WebAssembly build, driven by
// zetajs), in a hidden frame of its own: it draws Word and PowerPoint files as
// PDFs, which documents.ts turns into pages. It needs SharedArrayBuffer, so the
// frame is served with `Document-Isolation-Policy: isolate-and-credentialless`
// (the site, vite.config.ts and the desktop app say so). That isolates this
// frame alone, where the usual COOP/COEP headers would isolate the whole
// operator window and block the video players in it. Browsers without the
// header (Firefox and Safari in 2026) get "unsupported".
//
// The operator window talks to it with postMessage (OfficeRequest, OfficeReply).
import office from "../../office.json";

export type OfficeRequest = { type: "convert"; id: number; name: string; bytes: ArrayBuffer };
export type OfficeReply =
  | { type: "office"; state: "ready" | "unsupported" }
  | { type: "converted"; id: number; pdf: ArrayBuffer }
  | { type: "failed"; id: number; message: string };

/** The parts of zetaHelper.js this uses (zetajs ships it as plain JavaScript). */
interface ZetaHelperMain {
  thrPort: MessagePort;
  start(init: () => void): void;
}
declare const FS: { writeFile(path: string, data: Uint8Array): void; readFile(path: string): Uint8Array; unlink(path: string): void };

const reply = (message: OfficeReply, transfer: Transferable[] = []) => parent.postMessage(message, location.origin, transfer);

async function start() {
  if (!crossOriginIsolated) return reply({ type: "office", state: "unsupported" });
  const files = new URL("office/", document.baseURI).href;
  const { ZetaHelperMain } = (await import(/* @vite-ignore */ `${files}zetaHelper.js`)) as { ZetaHelperMain: new (thread: string, options: object) => ZetaHelperMain };
  const zeta = new ZetaHelperMain(`${files}thread.js`, { threadJsType: "module", wasmPkg: `url:${files}${office.version}/` });
  // LibreOffice's own log (Qt's warnings while it starts without a window) is not this app's errors
  const module = (window as unknown as { Module: { print?(s: string): void; printErr?(s: string): void } }).Module;
  module.print = module.printErr = (s: string) => console.debug("LibreOffice:", s);
  const waiting = new Map<number, (r: { ok: boolean; message?: string }) => void>();
  zeta.start(() => {
    zeta.thrPort.onmessage = (e: MessageEvent) => {
      if (e.data.cmd === "ready") reply({ type: "office", state: "ready" });
      else waiting.get(e.data.id)?.(e.data);
    };
  });

  addEventListener("message", async (e: MessageEvent<OfficeRequest>) => {
    if (e.origin !== location.origin || e.data?.type !== "convert") return;
    const { id, name, bytes } = e.data;
    // LibreOffice finds the file's type by its extension
    const ext = /\.[a-z0-9]+$/i.exec(name)?.[0] ?? "";
    const from = `/tmp/in-${id}${ext}`;
    const to = `/tmp/out-${id}.pdf`;
    FS.writeFile(from, new Uint8Array(bytes));
    const filter = /^\.(pptx?|odp)$/i.test(ext) ? "impress_pdf_Export" : "writer_pdf_Export";
    const done = await new Promise<{ ok: boolean; message?: string }>((resolve) => {
      waiting.set(id, resolve);
      zeta.thrPort.postMessage({ cmd: "convert", id, from, to, filter });
    });
    waiting.delete(id);
    FS.unlink(from);
    if (!done.ok) return reply({ type: "failed", id, message: done.message ?? "LibreOffice couldn't open it" });
    const pdf = FS.readFile(to).slice().buffer;
    FS.unlink(to);
    reply({ type: "converted", id, pdf }, [pdf]);
  });
}

void start();
