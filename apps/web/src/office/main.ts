// LibreOffice for the browser (LibreOffice 26.8 built for WebAssembly,
// docs/libreoffice-wasm.md, driven by zetajs), in a frame of its own. Hidden, it draws Word and PowerPoint files as
// PDFs, which documents.ts turns into pages. Shown (`office.html?edit`,
// OfficeEditor.tsx), it is LibreOffice's own Impress or Writer, editing a
// presentation's file, and saves it back (with a PDF of its pages, asked). It needs
// SharedArrayBuffer, so the frame is served with
// `Document-Isolation-Policy: isolate-and-credentialless` (the site,
// vite.config.ts and the desktop app say so). That isolates this frame alone,
// where the usual COOP/COEP headers would isolate the whole operator window and
// block the video players in it. Browsers without the header (Firefox and
// Safari in 2026) get "unsupported".
//
// The operator window talks to it with postMessage (OfficeRequest, OfficeReply).
import office from "../../office.json";
import { appFonts, FONT_DIR } from "./fonts.ts";

export type OfficeRequest =
  | { type: "convert"; id: number; name: string; bytes: ArrayBuffer }
  | { type: "open"; id: number; name: string; bytes: ArrayBuffer }
  /** With a PDF of its pages too, for a presentation that shows them. */
  | { type: "save"; id: number; pdf: boolean }
  /** A presentation's slideshow, played in the window (`office.html?show`). */
  | { type: "show"; id: number; name: string; bytes: ArrayBuffer }
  /** The slideshow's next click (or slide), back one, the next slide, a slide as it starts, or where it is (`state`). */
  | {
      type: "step";
      id: number;
      action: "next" | "prev" | "nextSlide" | "slide" | "state";
      index?: number;
    };
/**
 * Where a slideshow is: its slide among the slides it shows (-1 once stopped),
 * how many it shows, whether the slide has played all its animations, and
 * whether it went past the last slide (LibreOffice's end of the show).
 */
export interface ShowState {
  slide: number;
  count: number;
  running: boolean;
  played: boolean;
  ended: boolean;
  /** Milliseconds since the slide came: since its transition began. */
  since: number;
}
export type OfficeReply =
  | { type: "office"; state: "ready" | "unsupported" }
  | { type: "converted"; id: number; pdf: ArrayBuffer }
  | { type: "opened"; id: number }
  | { type: "saved"; id: number; file: ArrayBuffer; pdf: ArrayBuffer }
  | { type: "shown"; id: number; state: ShowState }
  /** The slideshow went on to another slide (told as it happens, also after a command's answer). */
  | { type: "moved"; state: ShowState }
  /** LibreOffice's own Save (its menu, toolbar or Ctrl+S): the app saves. */
  | { type: "save-asked" }
  | { type: "failed"; id: number; message: string };

/** The parts of zetaHelper.js this uses (zetajs ships it as plain JavaScript). */
interface ZetaHelperMain {
  thrPort: MessagePort;
  start(init: () => void): void;
}
declare const FS: {
  mkdirTree(path: string): void;
  writeFile(path: string, data: Uint8Array): void;
  readFile(path: string): Uint8Array;
  unlink(path: string): void;
};

const reply = (message: OfficeReply, transfer: Transferable[] = []) =>
  parent.postMessage(message, location.origin, transfer);
/** LibreOffice's filters: a file's own format, and PDF, by its extension. */
const isSlides = (ext: string) => /^\.(pptx?|odp)$/i.test(ext);
const FILTERS = {
  slides: ["Impress MS PowerPoint 2007 XML", "impress_pdf_Export"],
  text: ["MS Word 2007 XML", "writer_pdf_Export"],
} as const;
const editing = new URLSearchParams(location.search).has("edit");
const showing = new URLSearchParams(location.search).has("show");

async function start() {
  if (!crossOriginIsolated) return reply({ type: "office", state: "unsupported" });
  const canvas = document.getElementById("qtcanvas") as HTMLCanvasElement;
  if (editing) {
    // LibreOffice's window, the size of the frame; it takes the keyboard
    document.body.classList.add("editing");
    canvas.hidden = false;
    canvas.setAttribute("contenteditable", "true");
  } else if (showing) {
    // a slideshow (office.html?show): seen full size, moved on by the app alone, never by a click or a key
    document.body.classList.add("showing");
    canvas.hidden = false;
  }
  const files = new URL("office/", document.baseURI).href;
  const { ZetaHelperMain } = (await import(/* @vite-ignore */ `${files}zetaHelper.js`)) as {
    ZetaHelperMain: new (thread: string, options: object) => ZetaHelperMain;
  };
  const zeta = new ZetaHelperMain(`${files}thread.js`, {
    threadJsType: "module",
    wasmPkg: `url:${files}${office.version}/`,
  });
  // the app's fonts, where LibreOffice looks for them when it starts (fonts.ts)
  // (without them, LibreOffice still starts: its look-alikes instead)
  const fonts = await appFonts().catch((e: Error) => {
    console.warn("LibreOffice without the app's fonts:", e.message);
    return [];
  });
  const boot = (window as unknown as { Module: { preRun?: (() => void)[] } }).Module;
  boot.preRun = [
    () => {
      FS.mkdirTree(FONT_DIR);
      for (const f of fonts) FS.writeFile(`${FONT_DIR}/${f.name}`, f.bytes);
    },
  ];
  // LibreOffice's own log (Qt's warnings while it starts) is not this app's errors
  const module = (
    window as unknown as { Module: { print?(s: string): void; printErr?(s: string): void } }
  ).Module;
  module.print = module.printErr = (s: string) => console.debug("LibreOffice:", s);
  const waiting = new Map<
    number,
    (r: { ok: boolean; message?: string; state?: ShowState }) => void
  >();
  zeta.start(() => {
    zeta.thrPort.onmessage = (e: MessageEvent) => {
      if (e.data.cmd === "ready") reply({ type: "office", state: "ready" });
      else if (e.data.cmd === "save-asked") reply({ type: "save-asked" });
      else if (e.data.cmd === "moved") reply({ type: "moved", state: e.data.state });
      else waiting.get(e.data.id)?.(e.data);
    };
  });
  const run = (message: Record<string, unknown> & { id: number }) =>
    new Promise<{ ok: boolean; message?: string; state?: ShowState }>((resolve) => {
      waiting.set(message.id, resolve);
      zeta.thrPort.postMessage(message);
    }).finally(() => waiting.delete(message.id));
  const take = (path: string) => {
    const bytes = FS.readFile(path).slice().buffer;
    FS.unlink(path);
    return bytes;
  };
  /** The open document's extension, for saving it back the same. */
  let openExt = "";

  addEventListener("message", async (e: MessageEvent<OfficeRequest>) => {
    if (e.origin !== location.origin) return;
    const m = e.data;
    if (m?.type === "convert" || m?.type === "open") {
      // LibreOffice finds the file's type by its extension
      const ext = /\.[a-z0-9]+$/i.exec(m.name)?.[0] ?? "";
      const from = `/tmp/in-${m.id}${ext}`;
      FS.writeFile(from, new Uint8Array(m.bytes));
      if (m.type === "convert") {
        const to = `/tmp/out-${m.id}.pdf`;
        const done = await run({
          cmd: "convert",
          id: m.id,
          from,
          to,
          filter: FILTERS[isSlides(ext) ? "slides" : "text"][1],
        });
        FS.unlink(from);
        if (!done.ok)
          return reply({
            type: "failed",
            id: m.id,
            message: done.message ?? "LibreOffice couldn't open it",
          });
        const pdf = take(to);
        return reply({ type: "converted", id: m.id, pdf }, [pdf]);
      }
      openExt = ext;
      const done = await run({ cmd: "open", id: m.id, from });
      if (!done.ok)
        return reply({
          type: "failed",
          id: m.id,
          message: done.message ?? "LibreOffice couldn't open it",
        });
      // Qt sizes its window to the canvas when it is told the size changed
      setTimeout(() => dispatchEvent(new Event("resize")), 50);
      return reply({ type: "opened", id: m.id });
    }
    if (m?.type === "show") {
      const ext = /\.[a-z0-9]+$/i.exec(m.name)?.[0] ?? ".pptx";
      const from = `/tmp/show-${m.id}${ext}`;
      FS.writeFile(from, new Uint8Array(m.bytes));
      const done = await run({ cmd: "show", id: m.id, from });
      if (!done.ok)
        return reply({
          type: "failed",
          id: m.id,
          message: done.message ?? "LibreOffice couldn't play it",
        });
      setTimeout(() => dispatchEvent(new Event("resize")), 50);
      return reply({ type: "shown", id: m.id, state: done.state! });
    }
    if (m?.type === "step") {
      const done = await run({ cmd: "step", id: m.id, action: m.action, index: m.index });
      if (!done.ok)
        return reply({
          type: "failed",
          id: m.id,
          message: done.message ?? "LibreOffice couldn't do that",
        });
      return reply({ type: "shown", id: m.id, state: done.state! });
    }
    if (m?.type === "save") {
      const [filter, pdfFilter] = FILTERS[isSlides(openExt) ? "slides" : "text"];
      const to = `/tmp/saved-${m.id}${openExt}`;
      const pdf = m.pdf ? `/tmp/saved-${m.id}.pdf` : undefined;
      const done = await run({ cmd: "save", id: m.id, to, filter, pdf, pdfFilter });
      if (!done.ok)
        return reply({
          type: "failed",
          id: m.id,
          message: done.message ?? "LibreOffice couldn't save it",
        });
      const file = take(to);
      const pages = pdf ? take(pdf) : new ArrayBuffer(0);
      return reply({ type: "saved", id: m.id, file, pdf: pages }, [file, pages]);
    }
  });
}

void start();
