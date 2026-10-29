// Word (.docx) and PDF files, read in the browser into paragraphs for
// core/document.ts, and documents drawn as pages: a PDF with pdf.js, a Word or
// PowerPoint file first made a PDF by LibreOffice (src/office/main.ts). The
// readers are loaded only when a document is imported.
import type { DocParagraph } from "@ewport/core";
import type { OfficeReply, OfficeRequest } from "./office/main.ts";

/** A .docx as paragraphs: headings, lines all in bold, text, and table cells, with line breaks inside a paragraph as "\n". */
export async function readDocx(bytes: ArrayBuffer): Promise<DocParagraph[]> {
  const mammoth = await import("mammoth");
  // empty paragraphs are kept: in a lyric sheet they end a slide
  const { value } = await mammoth.convertToHtml({ arrayBuffer: bytes }, { ignoreEmptyParagraphs: false });
  const body = new DOMParser().parseFromString(value, "text/html").body;
  const out: DocParagraph[] = [];
  for (const el of body.querySelectorAll("h1, h2, h3, h4, h5, h6, p, li")) {
    if (el.tagName === "P" && el.closest("li")) continue;
    for (const br of el.querySelectorAll("br")) br.replaceWith("\n");
    const text = el.textContent ?? "";
    out.push({ text, kind: el.closest("td, th") ? "table" : /^H\d$/.test(el.tagName) ? "heading" : allBold(el, text) ? "bold" : "text" });
  }
  return out;
}

const allBold = (el: Element, text: string) => {
  const squash = (s: string) => s.replace(/\s/g, "");
  return squash(text) !== "" && squash([...el.querySelectorAll("strong, b")].map((b) => b.textContent).join("")) === squash(text);
};

async function pdfjs() {
  const [lib, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  return lib;
}

/**
 * A PDF's text in paragraphs, a blank one between pages; and how many pages
 * it has. A PDF has lines, not paragraphs: lines close together are one
 * paragraph again (a sentence wrapped onto the next line stays whole), and a
 * wider gap starts another.
 */
export async function readPdf(bytes: ArrayBuffer): Promise<{ paragraphs: DocParagraph[]; pages: number }> {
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
      line ??= { text: "", y: item.transform[5] as number, height: item.height || Math.abs(item.transform[3] as number) || 12 };
      line.text += item.str;
      if (item.hasEOL) (lines.push(line), (line = null));
    }
    if (line) lines.push(line);
    let paragraph = "";
    lines.forEach((l, i) => {
      const before = lines[i - 1];
      // more than about a line and a half from the one above: a new paragraph
      if (before && (!l.text.trim() || !before.text.trim() || before.y - l.y > Math.max(l.height, before.height) * 1.6 || l.y > before.y)) {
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

/** Each page drawn as a picture (WebP where the browser makes it, else PNG), `PAGE_WIDTH` pixels across. */
export async function pdfPages(bytes: ArrayBuffer, onPage: (n: number, of: number) => void): Promise<{ bytes: Uint8Array; type: string; width: number; height: number }[]> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(bytes.slice(0)) });
  const doc = await task.promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onPage(n, doc.numPages);
    const page = await doc.getPage(n);
    const plain = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: PAGE_WIDTH / plain.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    // a page with no background of its own is white paper, not transparent
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not draw the page"))), "image/webp", 0.92));
    out.push({ bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type, width: canvas.width, height: canvas.height });
    canvas.width = canvas.height = 0;
  }
  await task.destroy();
  return out;
}

/** Word and PowerPoint files LibreOffice draws as pages. */
export const OFFICE_FILES = /\.(docx|pptx)$/i;

/**
 * A Word or PowerPoint file as a PDF, made by LibreOffice in a hidden frame
 * that is opened for it and removed after (it takes a few hundred megabytes
 * while it is open). The first time, LibreOffice itself is downloaded (about
 * 60 MB); after that the offline copy has it.
 */
export async function officeToPdf(name: string, bytes: ArrayBuffer, onStatus: (s: string) => void): Promise<ArrayBuffer> {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "LibreOffice";
  frame.src = new URL("office.html", document.baseURI).href;
  const id = Date.now();
  let timer = 0;
  let listen = (_: MessageEvent<OfficeReply>) => {};
  try {
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const fail = (message: string) => reject(new Error(message));
      // slow church internet: the first download can take minutes
      timer = window.setTimeout(() => fail("LibreOffice took too long to start (is the internet connected?)"), 10 * 60_000);
      listen = (e) => {
        if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
        const m = e.data;
        if (m.type === "office" && m.state === "unsupported") fail("this browser can't run LibreOffice: use Chrome or Edge, or save the file as PDF");
        else if (m.type === "office" && m.state === "ready") {
          onStatus(`Drawing ${name} with LibreOffice…`);
          const copy = bytes.slice(0);
          frame.contentWindow!.postMessage({ type: "convert", id, name, bytes: copy } satisfies OfficeRequest, location.origin, [copy]);
        } else if (m.type === "converted" && m.id === id) resolve(m.pdf);
        else if (m.type === "failed" && m.id === id) fail(`LibreOffice couldn't draw it: ${m.message}`);
      };
      addEventListener("message", listen);
      frame.addEventListener("error", () => fail("LibreOffice couldn't be loaded"));
      onStatus("Starting LibreOffice… (the first time, it downloads about 60 MB)");
      document.body.append(frame);
    });
  } finally {
    clearTimeout(timer);
    removeEventListener("message", listen);
    frame.remove();
  }
}
