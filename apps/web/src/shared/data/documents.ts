// Word (.docx) and PDF files, read in the browser into paragraphs for
// core/document.ts, and documents drawn as pages: a PDF with pdf.js, a Word or
// PowerPoint file first made a PDF by LibreOffice (src/office/main.ts). The
// readers are loaded only when a document is imported.
import type { DocParagraph } from "@presenter/core";
import type { OfficeReply, OfficeRequest } from "../../office/main.ts";

/** A .docx as paragraphs: headings, lines all in bold, text, and table cells, with line breaks inside a paragraph as "\n". */
export async function readDocx(bytes: ArrayBuffer): Promise<DocParagraph[]> {
  const mammoth = await import("mammoth");
  // empty paragraphs are kept: in a lyric sheet they end a slide
  const { value } = await mammoth.convertToHtml(
    { arrayBuffer: bytes },
    { ignoreEmptyParagraphs: false },
  );
  const body = new DOMParser().parseFromString(value, "text/html").body;
  const out: DocParagraph[] = [];
  for (const el of body.querySelectorAll("h1, h2, h3, h4, h5, h6, p, li")) {
    if (el.tagName === "P" && el.closest("li")) continue;
    for (const br of el.querySelectorAll("br")) br.replaceWith("\n");
    const text = el.textContent ?? "";
    out.push({
      text,
      kind: el.closest("td, th")
        ? "table"
        : /^H\d$/.test(el.tagName)
          ? "heading"
          : allBold(el, text)
            ? "bold"
            : "text",
    });
  }
  return out;
}

const allBold = (el: Element, text: string) => {
  const squash = (s: string) => s.replace(/\s/g, "");
  return (
    squash(text) !== "" &&
    squash([...el.querySelectorAll("strong, b")].map((b) => b.textContent).join("")) ===
      squash(text)
  );
};

async function pdfjs() {
  const [lib, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  return lib;
}

/**
 * A PDF's text in paragraphs, a blank one between pages; and how many pages
 * it has. A PDF has lines, not paragraphs: lines close together are one
 * paragraph again (a sentence wrapped onto the next line stays whole), and a
 * wider gap starts another.
 */
export async function readPdf(
  bytes: ArrayBuffer,
): Promise<{ paragraphs: DocParagraph[]; pages: number }> {
  const lib = await pdfjs();
  // pdf.js takes the buffer over: it gets a copy
  const task = lib.getDocument({ data: new Uint8Array(bytes.slice(0)) });
  const doc = await task.promise;
  const paragraphs: DocParagraph[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    // the page's lines, each with where it sits and how tall its text is
    const lines: { text: string; y: number; height: number }[] = [];
    let line: { text: string; y: number; height: number } | null = null;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line ??= {
        text: "",
        y: item.transform[5] as number,
        height: item.height || Math.abs(item.transform[3] as number) || 12,
      };
      line.text += item.str;
      if (item.hasEOL) {
        lines.push(line);
        line = null;
      }
    }
    if (line) lines.push(line);
    let paragraph = "";
    lines.forEach((l, i) => {
      const before = lines[i - 1];
      // more than about a line and a half from the one above: a new paragraph
      if (
        before &&
        (!l.text.trim() ||
          !before.text.trim() ||
          before.y - l.y > Math.max(l.height, before.height) * 1.6 ||
          l.y > before.y)
      ) {
        if (paragraph.trim()) paragraphs.push({ text: paragraph.trim(), kind: "text" });
        paragraph = "";
      }
      paragraph += paragraph && !paragraph.endsWith(" ") ? ` ${l.text}` : l.text;
    });
    if (paragraph.trim()) paragraphs.push({ text: paragraph.trim(), kind: "text" });
    paragraphs.push({ text: "", kind: "text" });
  }
  const pages = doc.numPages;
  await task.destroy();
  return { paragraphs, pages };
}

/** Pages are drawn this wide, so they stay sharp when zoomed in on a 1920-wide screen. */
export const PAGE_WIDTH = 2880;

/** Slides LibreOffice draws are this wide, for a 4K output; their thumbnails, `THUMB_WIDTH`. */
export const SLIDE_WIDTH = 3840;
export const THUMB_WIDTH = 480;

type Picture = { bytes: Uint8Array; type: string; width: number; height: number };

/**
 * Each page drawn as a picture (WebP where the browser makes it, else PNG),
 * `width` pixels across; with `thumbWidth`, a small one of each too.
 */
export async function pdfPages(
  bytes: ArrayBuffer,
  onPage: (n: number, of: number) => void,
  width = PAGE_WIDTH,
  thumbWidth = 0,
): Promise<(Picture & { thumb?: Picture })[]> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(bytes.slice(0)) });
  const doc = await task.promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onPage(n, doc.numPages);
    const page = await doc.getPage(n);
    const plain = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / plain.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    // a page with no background of its own is white paper, not transparent
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const picture = async (c: HTMLCanvasElement): Promise<Picture> => {
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("could not draw the page"))),
          "image/webp",
          0.92,
        ),
      );
      return {
        bytes: new Uint8Array(await blob.arrayBuffer()),
        type: blob.type,
        width: c.width,
        height: c.height,
      };
    };
    const whole = await picture(canvas);
    let thumb: Picture | undefined;
    if (thumbWidth) {
      const small = document.createElement("canvas");
      small.width = thumbWidth;
      small.height = Math.round((canvas.height * thumbWidth) / canvas.width);
      const g = small.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(canvas, 0, 0, small.width, small.height);
      thumb = await picture(small);
      small.width = small.height = 0;
    }
    out.push({ ...whole, ...(thumb ? { thumb } : {}) });
    canvas.width = canvas.height = 0;
  }
  await task.destroy();
  return out;
}

/** Word and PowerPoint files LibreOffice draws as pages. */
export const OFFICE_FILES = /\.(docx|pptx)$/i;

// one hidden LibreOffice for every file drawn, one file at a time, closed when idle
let office: Promise<HTMLIFrameElement> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let idle = 0;
let converted = 0;
/** Files waiting for, or being drawn by, the hidden LibreOffice. */
let waiting = 0;
/** LibreOffice stays open this long after the last file it drew, for the next one (it takes a few hundred megabytes). */
const IDLE_MS = 30_000;

/** The hidden LibreOffice, started (the first time, it is downloaded: about 60 MB; after that the offline copy has it). */
function startOffice(onStatus: (s: string) => void): Promise<HTMLIFrameElement> {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "LibreOffice";
  frame.src = new URL("office.html", document.baseURI).href;
  let timer = 0;
  let listen = (_: MessageEvent<OfficeReply>) => {};
  return new Promise<HTMLIFrameElement>((resolve, reject) => {
    const fail = (message: string) => {
      frame.remove();
      reject(new Error(message));
    };
    // slow church internet: the first download can take minutes
    timer = window.setTimeout(
      () => fail("LibreOffice took too long to start (is the internet connected?)"),
      10 * 60_000,
    );
    listen = (e) => {
      if (
        e.source !== frame.contentWindow ||
        e.origin !== location.origin ||
        e.data.type !== "office"
      )
        return;
      if (e.data.state === "unsupported")
        fail("this browser can't run LibreOffice: use Chrome or Edge, or save the file as PDF");
      else resolve(frame);
    };
    addEventListener("message", listen);
    frame.addEventListener("error", () => fail("LibreOffice couldn't be loaded"));
    onStatus("Starting LibreOffice… (the first time, it downloads about 60 MB)");
    document.body.append(frame);
  }).finally(() => {
    clearTimeout(timer);
    removeEventListener("message", listen);
  });
}

/** One file drawn as a PDF by the LibreOffice in `frame`. */
function convert(frame: HTMLIFrameElement, name: string, bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const id = ++converted;
  let listen = (_: MessageEvent<OfficeReply>) => {};
  return new Promise<ArrayBuffer>((resolve, reject) => {
    listen = (e) => {
      if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
      const m = e.data;
      if (m.type === "converted" && m.id === id) resolve(m.pdf);
      else if (m.type === "failed" && m.id === id)
        reject(new Error(`LibreOffice couldn't draw it: ${m.message}`));
    };
    addEventListener("message", listen);
    const copy = bytes.slice(0);
    frame.contentWindow!.postMessage(
      { type: "convert", id, name, bytes: copy } satisfies OfficeRequest,
      location.origin,
      [copy],
    );
  }).finally(() => removeEventListener("message", listen));
}

/**
 * A Word or PowerPoint file as a PDF, made by LibreOffice in a hidden frame,
 * shared by every file drawn: they wait their turn, and it is removed when
 * none has come for a while.
 */
export function officeToPdf(
  name: string,
  bytes: ArrayBuffer,
  onStatus: (s: string) => void,
): Promise<ArrayBuffer> {
  waiting++;
  const run = queue.then(async () => {
    clearTimeout(idle);
    office ??= startOffice(onStatus);
    try {
      const frame = await office;
      onStatus(`Drawing ${name} with LibreOffice…`);
      return await convert(frame, name, bytes);
    } catch (e) {
      // started again for the next file
      void office.then(
        (f) => f.remove(),
        () => {},
      );
      office = null;
      throw e;
    }
  });
  queue = run
    .catch(() => {})
    .finally(() => {
      waiting--;
      idle = window.setTimeout(closeIdleOffice, IDLE_MS);
    });
  return run;
}

/** Removes the hidden LibreOffice when it has nothing to draw: before LibreOffice is opened to edit, say, so two don't run at once. */
export function closeIdleOffice() {
  if (waiting) return;
  clearTimeout(idle);
  void office?.then(
    (f) => f.remove(),
    () => {},
  );
  office = null;
}
