// Presentations as files: decks kept as their PowerPoint files and drawn by PowerPoint or
// LibreOffice, documents' pages, and slide templates, edited in LibreOffice (or Office).
import { useRef } from "react";
import {
  DESIGN_LAYOUTS,
  framesFromFile,
  lookOfTemplate,
  pageSlide,
  readPptx,
  templateFileOf,
  templateFiles,
  templateFromSlides,
  templateOf,
  templateSlide,
  writePptx,
  type Fill,
  type Presentation,
  type PresentationSlide,
  type Theme,
} from "@presenter/core";
import { getAll, putAll, sha256, type Settings } from "../../shared/data/store.ts";
import { getFile } from "../../shared/data/sync.ts";
import { companionStatus, officePdf } from "../../shared/platform/companion.ts";
import { fileName, presentationFiles, storeMedia } from "./libraryFiles.ts";
import type { useCompanion } from "./useCompanion.ts";
import type { Dialogs } from "./useDialogs.ts";
import type { Library } from "./useLibrary.ts";
import type { SetStatus } from "./useStatus.ts";

/** What draws a PowerPoint deck's slides as pictures. */
type Drawer = "PowerPoint" | "LibreOffice";

export function useDecks({
  settings,
  themes,
  presentations,
  media,
  setPresentations,
  setThemes,
  setMedia,
  reload,
  dropFilesOf,
  dropTemplateFiles,
  templates,
  saveTheme,
  setEditingFile,
  setCompanion,
  setStatus,
}: Pick<
  Library,
  | "themes"
  | "presentations"
  | "media"
  | "setPresentations"
  | "setThemes"
  | "setMedia"
  | "reload"
  | "dropFilesOf"
  | "dropTemplateFiles"
  | "templates"
  | "saveTheme"
> &
  Pick<Dialogs, "setEditingFile"> &
  Pick<ReturnType<typeof useCompanion>, "setCompanion"> & {
    settings: Settings;
    setStatus: SetStatus;
  }) {
  // ---- presentations of Word, PDF and PowerPoint documents, once the operator has said what
  // they are

  /**
   * Stores a presentation made from a document, with its files, and the
   * original when it is kept. The same file imported again replaces its
   * earlier copy, and the files only that copy used go with it.
   */
  async function addDocumentPresentation(
    p: Presentation,
    files: { path: string; bytes: Uint8Array }[],
    original?: { name: string; bytes: ArrayBuffer },
  ) {
    const folder = `Documents/${p.id.replace(/[^\w.-]+/g, "-")}`;
    const source = original ? `${folder}/${original.name}` : undefined;
    const before = presentations.find((x) => x.id === p.id);
    await putAll(
      "media",
      await storeMedia([
        ...files,
        ...(original && source ? [{ path: source, bytes: new Uint8Array(original.bytes) }] : []),
      ]),
    );
    const made = source ? { ...p, source } : p;
    await putAll("presentations", [made]);
    if (before) await dropFilesOf(before, [made]);
    await reload();
    setStatus(
      `Added the presentation "${p.title}": ${p.slides.length} ${p.slides.length === 1 ? "slide" : "slides"}`,
    );
  }

  /** A document shown as it is: each page a picture on a slide. A Word or PowerPoint file is made a PDF first, by Word or PowerPoint through the companion where it can, else by LibreOffice. */
  async function addPages(name: string, bytes: ArrayBuffer, keep: boolean) {
    const d = await import("../../shared/data/documents.ts");
    const office = async () => {
      setStatus(`Drawing ${name}…`);
      return (
        (await officePdf(name, new Uint8Array(bytes)).catch(() => null)) ??
        (await d.officeToPdf(name, bytes, setStatus))
      );
    };
    const pdf = d.OFFICE_FILES.test(name) ? await office() : bytes;
    await addPagesOf(name, pdf, keep ? { name, bytes } : undefined);
  }

  /** A presentation of a PDF's pages, for a document called `name`; with the original to keep. */
  async function addPagesOf(
    name: string,
    pdf: ArrayBuffer,
    original?: { name: string; bytes: ArrayBuffer },
  ) {
    const d = await import("../../shared/data/documents.ts");
    const pages = await d.pdfPages(pdf, (n, of) => setStatus(`Drawing page ${n} of ${of}…`));
    const id = `pages:${name}`;
    const folder = `Documents/${id.replace(/[^\w.-]+/g, "-")}`;
    const files = pages.map((page, i) => ({
      path: `${folder}/page-${i + 1}.${page.type === "image/webp" ? "webp" : "png"}`,
      bytes: page.bytes,
    }));
    const slides = pages.map((page, i) =>
      pageSlide(files[i]!.path, page.width, page.height, `Page ${i + 1}`),
    );
    await addDocumentPresentation(
      { id, title: name.replace(/\.(pdf|docx|pptx)$/i, ""), slides, looping: false },
      files,
      original,
    );
  }

  // ---- decks, as PowerPoint files

  /** A library file's bytes, by its path; undefined when it isn't on this computer (yet). */
  async function libraryFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
  }

  /** A presentation as a PowerPoint file (core/pptxWrite.ts), with the pictures its slides show. */
  async function asPptx(p: Presentation) {
    // the template its slides were made in gives the file its master and layouts, for slides added in LibreOffice
    const template = p.templateId ? templateOf(p.templateId, themes) : undefined;
    return writePptx(
      p,
      await picturesOf([...presentationFiles(p), ...(template ? templateFiles(template) : [])]),
      template,
    );
  }

  /** The pictures among library files, to write into a PowerPoint file. */
  async function picturesOf(paths: string[]) {
    const pictures = new Map<string, Uint8Array>();
    for (const path of new Set(paths)) {
      const bytes = /\.(png|jpe?g|gif|bmp|svg|webp)$/i.test(path)
        ? await libraryFile(path)
        : undefined;
      if (bytes) pictures.set(path, bytes);
    }
    return (path: string) => pictures.get(path);
  }

  /**
   * A presentation, open in LibreOffice to edit (OfficeEditor.tsx). A deck is
   * its PowerPoint file, written from its slides the first time (one from
   * EasyWorship, or made before files were kept); a document's pages are the
   * Word or PowerPoint file they show, when it was kept.
   */
  async function editPresentation(p: Presentation) {
    const own = p.source && /\.(docx|pptx)$/i.test(p.source) ? p.source : undefined;
    const pages = p.slides.some((s) => s.page);
    if (pages && !own)
      return setStatus(
        `"${p.title}" shows a document's pages, and the document wasn't kept: import it again, keeping it, to edit it`,
        "error",
      );
    const bytes =
      own && (pages || own.toLowerCase().endsWith(".pptx"))
        ? await libraryFile(own)
        : await asPptx(p);
    if (!bytes) return setStatus(`The file of "${p.title}" isn't on this computer yet`, "error");
    const name =
      own && (pages || own.toLowerCase().endsWith(".pptx"))
        ? own.split("/").pop()!
        : `${fileName(p.title)}.pptx`;
    setEditingFile({
      title: p.title,
      name,
      bytes: bytes.slice().buffer,
      pdf: true,
      save: (file, pdf, by) => saveEditedFile(p, name, file, pdf, by),
    });
  }

  /**
   * A deck as PowerPoint or LibreOffice draws it, asked for: its own
   * PowerPoint file, or for one without (from EasyWorship) its file written
   * first, as editing it would.
   */
  async function drawPresentation(p: Presentation) {
    if (!p.source?.toLowerCase().endsWith(".pptx"))
      return saveDeck(p, `${fileName(p.title)}.pptx`, await asPptx(p), "Saved");
    const bytes = await libraryFile(p.source);
    if (!bytes) return setStatus(`The file of "${p.title}" isn't on this computer yet`, "error");
    const by = await drawer();
    setStatus(`${by} is drawing the slides of "${p.title}"…`);
    drawLater(p, p.source.split("/").pop()!, bytes, "", undefined, by);
  }

  /** What draws a deck's slides: PowerPoint, when the companion can drive it here; else LibreOffice, in the browser. */
  const drawer = async (): Promise<Drawer> => {
    const status = await companionStatus(800);
    setCompanion(status);
    return status?.pictures ? "PowerPoint" : "LibreOffice";
  };

  /** A new presentation: a title slide in the default template, open in LibreOffice; it is kept when saved. */
  async function newPresentation() {
    const template = templateOf(settings.presentationTemplateId, themes);
    const taken = new Set(presentations.map((x) => x.title));
    let title = "New presentation";
    for (let n = 2; taken.has(title); n++) title = `New presentation ${n}`;
    const p: Presentation = {
      id: `deck:${crypto.randomUUID()}`,
      title,
      slides: [templateSlide(template, "title", [title], [])],
      looping: false,
      templateId: template.id,
    };
    const name = `${fileName(title)}.pptx`;
    setEditingFile({
      title,
      name,
      bytes: (await asPptx(p)).slice().buffer,
      isNew: true,
      pdf: true,
      save: (file, pdf, by) => saveEditedFile(p, name, file, pdf, by),
    });
  }

  /**
   * A file saved in LibreOffice, kept as the presentation's own, and the
   * presentation made from it again: a document's pages drawn again from the
   * PDF LibreOffice saved with it, a deck's slides read again.
   */
  async function saveEditedFile(
    p: Presentation,
    name: string,
    file: ArrayBuffer,
    pdf: ArrayBuffer,
    by?: "PowerPoint" | "Word",
  ) {
    if (p.slides.some((s) => s.page)) await addPagesOf(name, pdf, { name, bytes: file });
    else
      await saveDeck(
        p,
        name,
        new Uint8Array(file),
        presentations.some((x) => x.id === p.id) ? "Saved" : "Added",
        pdf.byteLength ? pdf : undefined,
        by === "PowerPoint" ? "PowerPoint" : "LibreOffice",
      );
  }

  /**
   * A PowerPoint file as a presentation: the file is kept as the
   * presentation's own, and its slides are what it shows, as PowerPoint or
   * LibreOffice draws them (drawnSlides), after this: from `pdf`, saved with
   * it in LibreOffice, else by PowerPoint through the companion, else in a
   * hidden LibreOffice; the app's own drawing shows
   * till then (about 20 s for 45 slides, here). Its slides' boxes and pictures are read too, for their words and
   * where LibreOffice can't run; the pictures are the library's own files
   * again, not copies: by the path this app wrote into the file
   * (pptxWrite.ts), else by their content.
   */
  async function saveDeck(
    p: Presentation,
    name: string,
    bytes: Uint8Array,
    done = "Saved",
    pdf?: ArrayBuffer,
    pdfBy: Drawer = "LibreOffice",
  ) {
    const records = await getAll("media");
    const stored = new Set(records.map((m) => m.path));
    const { presentation, media, skipped } = readPptx(bytes, p.id, p.title, (path) =>
      stored.has(path),
    );
    // the library's file with the same content, the Images/ and Videos/ ones first
    const byHash = new Map(
      records
        .sort(
          (a, b) =>
            Number(/^(Images|Videos)\//.test(a.path)) - Number(/^(Images|Videos)\//.test(b.path)),
        )
        .map((m) => [m.hash, m.path]),
    );
    const same = new Map<string, string>();
    for (const m of media) {
      const path = byHash.get(await sha256(m.bytes as BufferSource));
      if (path) same.set(m.path, path);
    }
    const file = (f: string) => same.get(f) ?? f;
    const fill = (f: Fill): Fill =>
      f.kind === "image" || f.kind === "video" ? { ...f, file: file(f.file) } : f;
    const slides = presentation.slides.map((s) => ({
      ...s,
      background: s.background && fill(s.background),
      images: s.images.map((i) => ({ ...i, file: file(i.file) })),
      texts: s.texts.map((t) =>
        t.box.fill ? { ...t, box: { ...t.box, fill: fill(t.box.fill) } } : t,
      ),
    }));
    const source = p.source?.toLowerCase().endsWith(".pptx")
      ? p.source
      : `Documents/${p.id.replace(/[^\w.-]+/g, "-")}/${name}`;
    const made: Presentation = { ...p, slides, source };
    const before = presentations.find((x) => x.id === p.id);
    await putAll(
      "media",
      await storeMedia([...media.filter((m) => !same.has(m.path)), { path: source, bytes }]),
    );
    await putAll("presentations", [made]);
    if (before) await dropFilesOf(before, [made]);
    await reload();
    const count = `${made.slides.length} ${made.slides.length === 1 ? "slide" : "slides"}`;
    const by = pdf ? pdfBy : await drawer();
    setStatus(`${done} the presentation "${p.title}": ${count}; ${by} is drawing them…`);
    drawLater(
      made,
      name,
      bytes,
      skipped.length ? ` (left out: ${skipped.join(", ")})` : "",
      pdf,
      by,
    );
  }

  /**
   * A deck's slides as `by` draws them from its file: from the PDF saved with
   * it, else made by PowerPoint through the companion (companion.ts
   * officePdf), else in a hidden LibreOffice (documents.ts officeToPdf),
   * at 4K with a thumbnail each, under PowerPoint/<id>/. A slide with a video
   * stays as the app draws it. When the PDF's pages aren't the deck's slides,
   * it says so, and the deck stays as it was.
   */
  async function drawnSlides(
    p: Presentation,
    name: string,
    bytes: Uint8Array,
    pdf?: ArrayBuffer,
    by: Drawer = "LibreOffice",
  ) {
    const d = await import("../../shared/data/documents.ts");
    // quietly: the operator has gone on to other things
    const quiet = () => {};
    const office =
      !pdf && by === "PowerPoint"
        ? await officePdf(name, bytes).catch((e: Error) => {
            console.warn(`PowerPoint couldn't draw ${name}:`, e.message);
            return null;
          })
        : null;
    // PowerPoint unable after all: LibreOffice
    const drew: Drawer = pdf || office ? by : "LibreOffice";
    const made = pdf ?? office ?? (await d.officeToPdf(name, bytes.slice().buffer, quiet));
    const pages = await d.pdfPages(made, quiet, d.SLIDE_WIDTH, d.THUMB_WIDTH);
    if (pages.length !== p.slides.length)
      throw new Error(`${drew} drew ${pages.length} slides, not ${p.slides.length}`);
    const folder = `PowerPoint/${p.id.replace(/[^\w.-]+/g, "-")}`;
    const files: { path: string; bytes: Uint8Array }[] = [];
    const video = (s: PresentationSlide) =>
      [s.background, ...s.texts.map((t) => t.box.fill)].some((f) => f?.kind === "video");
    const slides = p.slides.map((s, i): PresentationSlide => {
      const { drawn: _, ...own } = s;
      if (video(s)) return own;
      const page = pages[i]!;
      const ext = page.type === "image/webp" ? "webp" : "png";
      const [file, thumb] = [
        `${folder}/slide-${i + 1}.${ext}`,
        `${folder}/slide-${i + 1}-small.${ext}`,
      ];
      files.push({ path: file, bytes: page.bytes }, { path: thumb, bytes: page.thumb!.bytes });
      return { ...own, drawn: { file, thumb, width: page.width, height: page.height } };
    });
    return { slides, files, drew };
  }

  // decks drawn in a hidden LibreOffice, one at a time (it takes a few hundred megabytes while it runs)
  const drawing = useRef(Promise.resolve());
  /** A deck drawn by `by` after it is kept (from `pdf` when LibreOffice saved one), unless it changed or went meanwhile. */
  function drawLater(
    p: Presentation,
    name: string,
    bytes: Uint8Array,
    left: string,
    pdf?: ArrayBuffer,
    by: Drawer = "LibreOffice",
  ) {
    drawing.current = drawing.current.then(async () => {
      const drawn = await drawnSlides(p, name, bytes, pdf, by).catch((e: Error) => e.message);
      const now = (await getAll("presentations")).find((x) => x.id === p.id);
      if (
        !now ||
        now.source !== p.source ||
        JSON.stringify(now.slides) !== JSON.stringify(p.slides)
      )
        return;
      if (typeof drawn === "string")
        return setStatus(`"${p.title}" is shown as the app draws it${left}: ${drawn}`);
      await putAll("media", await storeMedia(drawn.files));
      await putAll("presentations", [{ ...now, slides: drawn.slides }]);
      await reload();
      setStatus(`${drawn.drew} drew the slides of "${p.title}"`);
    });
  }

  /** A PowerPoint file as slides to show and edit: its text boxes, pictures and backgrounds; the file is the presentation's own. */
  async function addPptxSlides(name: string, bytes: ArrayBuffer) {
    const id = `pptx:${name}`;
    await saveDeck(
      {
        ...(presentations.find((x) => x.id === id) ?? { id, slides: [], looping: false }),
        title: name.replace(/\.pptx$/i, ""),
      },
      name,
      new Uint8Array(bytes),
      "Added",
    );
  }

  /** Slides made by AI from a document (DocumentSlides.tsx), kept as a PowerPoint file to edit in LibreOffice. */
  async function addDeck(p: Presentation) {
    await saveDeck(p, `${fileName(p.title)}.pptx`, await asPptx(p), "Added");
  }

  async function renamePresentation(p: Presentation, title: string) {
    if (!title.trim() || title.trim() === p.title) return;
    const made = { ...p, title: title.trim() };
    await putAll("presentations", [made]);
    setPresentations((list) =>
      list.map((x) => (x.id === p.id ? made : x)).sort((a, b) => a.title.localeCompare(b.title)),
    );
    setStatus(`Renamed the presentation "${made.title}"`);
  }

  // ---- slide templates, as files edited in LibreOffice (core/templateFile.ts)

  /**
   * A template from a presentation's look (a church's own PowerPoint), opened
   * in LibreOffice to finish before it is kept. A background picture of the
   * presentation's own is kept under Images/ too, so the template keeps it
   * when the presentation is deleted.
   */
  async function templateFromPresentation(p: Presentation) {
    const t = templateFromSlides(p, `theme-${crypto.randomUUID()}`);
    if (!t) return;
    const bg = t.look!.background;
    if (bg && (bg.kind === "image" || bg.kind === "video") && !/^(Images|Videos)\//.test(bg.file)) {
      const record = (await getAll("media")).find((m) => m.path === bg.file);
      if (record) {
        const ext = bg.file.split(".").pop();
        const taken = new Set(media);
        let path = `${bg.kind === "image" ? "Images" : "Videos"}/${p.title} background.${ext}`;
        for (let n = 2; taken.has(path); n++)
          path = path.replace(/( \(\d+\))?\.[^.]+$/, ` (${n}).${ext}`);
        await putAll("media", [{ ...record, path }]);
        setMedia((all) => [...all, path].sort());
        const look = { ...t.look!, background: { ...bg, file: path } };
        Object.assign(t, { look, background: look.background });
      }
    }
    await editTemplate(t, true);
  }

  /**
   * A template, open in LibreOffice: its file, or for one never edited there
   * (a built-in one, the AI's) its file as written from its design. `isNew`,
   * it is kept only when saved.
   */
  async function editTemplate(t: Theme, isNew = false) {
    // one made before designs (EasyWorship's) is its look's
    const base = t.look || t.frames ? t : { ...t, look: lookOfTemplate(t) };
    const background = base.look?.background?.kind === "image" ? [base.look.background.file] : [];
    const bytes = t.file
      ? await libraryFile(t.file)
      : templateFileOf(base, await picturesOf([...templateFiles(base), ...background]));
    if (!bytes)
      return setStatus(`The file of the template "${t.title}" isn't on this computer yet`, "error");
    const name = `${fileName(t.title)}.pptx`;
    setEditingFile({
      title: t.title,
      name,
      bytes: bytes.slice().buffer,
      isNew,
      save: (file) => saveTemplateFile(base, new Uint8Array(file)),
    });
  }

  /** A new template: a copy of the default one, open in LibreOffice, kept when saved. */
  async function newTemplate() {
    const taken = new Set(templates.map((t) => t.title));
    let title = "New template";
    for (let n = 2; taken.has(title); n++) title = `New template ${n}`;
    const from = templateOf(settings.presentationTemplateId, themes);
    await editTemplate(
      { ...structuredClone(from), id: `theme-${crypto.randomUUID()}`, title, edited: true },
      true,
    );
  }

  /**
   * A template's file as saved in LibreOffice, kept under Templates/<id>/,
   * and its frames read from it; a box an example lost is the template's
   * own again, and said so.
   */
  async function saveTemplateFile(t: Theme, bytes: Uint8Array) {
    const stored = new Set((await getAll("media")).map((m) => m.path));
    const { frames, fallbacks, media } = framesFromFile(bytes, t, (path) => stored.has(path));
    const file = `Templates/${t.id.replace(/[^\w.-]+/g, "-")}/template.pptx`;
    await putAll("media", await storeMedia([...media, { path: file, bytes }]));
    const made: Theme = { ...t, file, frames, background: frames.point.background, edited: true };
    const before = themes.find((x) => x.id === t.id);
    await putAll("themes", [made]);
    setThemes((list) => (before ? list.map((x) => (x.id === t.id ? made : x)) : [...list, made]));
    if (before) await dropTemplateFiles(before, [made]);
    const lost = fallbacks.map((l) => DESIGN_LAYOUTS.find((d) => d.id === l)!.title.toLowerCase());
    setStatus(
      `${templates.some((x) => x.id === t.id) ? "Saved" : "Added"} the template "${t.title}"${lost.length ? `. A box was missing on the ${lost.join(", ")} ${lost.length === 1 ? "example" : "examples"}: those slides keep the template's earlier one` : ""}`,
      lost.length ? "error" : "info",
    );
  }

  async function renameTemplate(t: Theme, title: string) {
    if (!title.trim() || title.trim() === t.title) return;
    await saveTheme({ ...t, title: title.trim(), edited: true });
  }

  return {
    addDocumentPresentation,
    addPages,
    editPresentation,
    drawPresentation,
    newPresentation,
    addPptxSlides,
    addDeck,
    renamePresentation,
    templateFromPresentation,
    editTemplate,
    newTemplate,
    renameTemplate,
  };
}
