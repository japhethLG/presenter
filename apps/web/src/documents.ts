// Word (.docx) and PDF files, read in the browser into paragraphs for
// core/document.ts, and PDF pages drawn as pictures. The readers (mammoth.js,
// pdf.js) are loaded only when a document is imported.
import type { DocParagraph } from "@ewport/core";

/** A .docx as paragraphs: headings, lines all in bold, and text, with line breaks inside a paragraph as "\n". */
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
    out.push({ text, kind: /^H\d$/.test(el.tagName) ? "heading" : allBold(el, text) ? "bold" : "text" });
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

/** A PDF's text: each line a paragraph, a blank one between pages; and how many pages it has. */
export async function readPdf(bytes: ArrayBuffer): Promise<{ paragraphs: DocParagraph[]; pages: number }> {
  const lib = await pdfjs();
  // pdf.js takes the buffer over: it gets a copy
  const task = lib.getDocument({ data: new Uint8Array(bytes.slice(0)) });
  const doc = await task.promise;
  const paragraphs: DocParagraph[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    let line = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) (paragraphs.push({ text: line, kind: "text" }), (line = ""));
    }
    if (line) paragraphs.push({ text: line, kind: "text" });
    paragraphs.push({ text: "", kind: "text" });
  }
  const pages = doc.numPages;
  await task.destroy();
  return { paragraphs, pages };
}

/** Each page drawn as a PNG, 1920 pixels across. */
export async function pdfPages(bytes: ArrayBuffer, onPage: (n: number, of: number) => void): Promise<{ png: Uint8Array; width: number; height: number }[]> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(bytes.slice(0)) });
  const doc = await task.promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onPage(n, doc.numPages);
    const page = await doc.getPage(n);
    const plain = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1920 / plain.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not draw the page"))), "image/png"));
    out.push({ png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
  }
  await task.destroy();
  return out;
}
