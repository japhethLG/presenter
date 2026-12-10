// Importing: files from the computer (pictures, videos, documents, EasyWorship packages, Bibles),
// EasyWorship profile folders, lyric sheets, and the queue of documents waiting to be asked about.
import { useState } from "react";
import { gzipSync } from "fflate";
import {
  readEwb,
  readEwFiles,
  readEwPackage,
  readZefania,
  type DocSong,
  type EwImport,
} from "@presenter/core";
import { sqlJs } from "../../shared/platform/platform.ts";
import { getAll, putAll, putFile } from "../../shared/data/store.ts";
import { getFile } from "../../shared/data/sync.ts";
import { newSong } from "../editors/SongEditor.tsx";
import { MEDIA_FILES, storeMedia } from "./libraryFiles.ts";
import type { Dialogs } from "./useDialogs.ts";
import type { Library } from "./useLibrary.ts";
import type { SetStatus } from "./useStatus.ts";

export function useImports({
  addMedia,
  reload,
  saveCollection,
  setAiDocument,
  setStatus,
}: Pick<Library, "addMedia" | "reload" | "saveCollection"> &
  Pick<Dialogs, "setAiDocument"> & { setStatus: SetStatus }) {
  // documents waiting for the operator to say what to make of them: Word, PDF and PowerPoint
  // files (DocumentImport.tsx), and lyric sheets, chosen as such, for songs (LyricSheetImport.tsx)
  const [documents, setDocuments] = useState<{ name: string; bytes: ArrayBuffer; as?: "lyrics" }[]>(
    [],
  );

  async function importFiles(files: FileList) {
    const SQL = await sqlJs();
    const done: string[] = [];
    const pictures = Array.from(files).filter((f) => MEDIA_FILES.test(f.name));
    if (pictures.length) done.push((await addMedia(pictures)).report);
    // Word, PDF and PowerPoint: asked about one by one (pages, slides or passages)
    const papers = Array.from(files).filter((f) => /\.(docx|pdf|pptx)$/i.test(f.name));
    if (papers.length) {
      const read = await Promise.all(
        papers.map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() })),
      );
      setDocuments((queue) => [...queue, ...read]);
    }
    for (const file of Array.from(files).filter(
      (f) => !pictures.includes(f) && !papers.includes(f),
    )) {
      setStatus(`Importing ${file.name}…`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.ewpck$/i.test(file.name)) {
        done.push(await store(file.name, readEwPackage(bytes, SQL)));
      } else if (/\.ewb$/i.test(file.name)) {
        const bible = readEwb(new SQL.Database(bytes));
        await putAll("bibles", [
          {
            id: bible.abbrev,
            name: bible.name,
            abbrev: bible.abbrev,
            hash: await putFile(bytes, "application/octet-stream"),
          },
        ]);
        done.push(`${file.name}: ${bible.name}`);
      } else if (/\.xml$/i.test(file.name)) {
        // an open Bible (Zefania XML), kept in the app's own format
        try {
          const bible = readZefania(new TextDecoder().decode(bytes));
          const packed = gzipSync(new TextEncoder().encode(JSON.stringify(bible)), { level: 9 });
          await putAll("bibles", [
            {
              id: bible.abbrev,
              name: bible.name,
              abbrev: bible.abbrev,
              hash: await putFile(packed, "application/gzip"),
              format: "json",
            },
          ]);
          done.push(`${file.name}: ${bible.name}`);
        } catch (e) {
          done.push(`${file.name}: ${(e as Error).message}`);
        }
      } else if (/\.doc$/i.test(file.name)) {
        done.push(
          `${file.name}: not a file this app reads (Word 97–2003): open it in Word or Google Docs and save it as .docx`,
        );
      } else
        done.push(
          `${file.name}: not a picture, video, Word or PDF document, PowerPoint file (.pptx), EasyWorship package (.ewpck) or Bible (.ewb, Zefania .xml)`,
        );
    }
    // the result is shown once the library has reloaded, so it never runs ahead of the lists
    await reload();
    if (done.length)
      setStatus(
        done.join("; "),
        done.some((d) => /: not an? |: too large/.test(d)) ? "error" : "info",
      );
  }

  // ---- Word and PDF documents, once the operator has said what they are

  /** Songs from a lyric sheet; with a collection name, gathered in a new collection. */
  async function addDocumentSongs(list: DocSong[], collection?: string) {
    const made = list.map((s) => ({
      ...newSong(),
      title: s.title,
      sections: s.sections,
      edited: true,
    }));
    await putAll("songs", made);
    if (collection)
      saveCollection({
        id: crypto.randomUUID(),
        title: collection,
        songIds: made.map((s) => s.id),
      });
    await reload();
    setStatus(
      `Added ${made.length} ${made.length === 1 ? "song" : "songs"}${collection ? ` in the collection "${collection}"` : ""}`,
    );
  }

  /** Lyric sheets chosen as such ("Songs from a lyric sheet…"), for LyricSheetImport.tsx. */
  async function importLyricSheets(files: FileList) {
    const read = await Promise.all(
      Array.from(files).map(async (f) => ({
        name: f.name,
        bytes: await f.arrayBuffer(),
        as: "lyrics" as const,
      })),
    );
    setDocuments((queue) => [...queue, ...read]);
  }

  /** Stores an import; returns the line that reports it. */
  async function store(name: string, imported: EwImport): Promise<string> {
    // Songs and themes edited here win over a later import of the same one.
    const edited = new Set((await getAll("songs")).filter((s) => s.edited).map((s) => s.id));
    const fresh = imported.songs.filter((s) => !edited.has(s.id));
    const kept = imported.songs.length - fresh.length;
    await putAll("songs", fresh);
    const editedThemes = new Set((await getAll("themes")).filter((t) => t.edited).map((t) => t.id));
    await putAll(
      "themes",
      imported.themes.filter((t) => !editedThemes.has(t.id)),
    );
    await putAll("presentations", imported.presentations);
    await putAll("media", await storeMedia(imported.media));
    return `${name}: ${imported.songs.length} songs${kept ? ` (${kept} edited here kept)` : ""}, ${imported.themes.length} themes, ${imported.presentations.length} presentations, ${imported.media.length} media files`;
  }

  /** An EasyWorship profile folder, e.g. /Users/Shared/Softouch/Easyworship/Default on a Mac. */
  async function importProfile(list: FileList) {
    const SQL = await sqlJs();
    const wanted = Array.from(list).filter(
      (f) =>
        /\/Data\/(Songs|SongWords|PresentationLayouts)\.db$/.test(f.webkitRelativePath) ||
        /\/Resources\/(Images|Videos)\//.test(f.webkitRelativePath),
    );
    const folder = list[0]?.webkitRelativePath.split("/")[0] ?? "folder";
    if (!wanted.some((f) => f.name === "Songs.db"))
      return setStatus(
        `${folder}: no EasyWorship databases found (pick the profile folder, e.g. Easyworship/Default)`,
        "error",
      );
    setStatus(`Importing ${folder}…`);
    const files: Record<string, Uint8Array> = {};
    for (const f of wanted) files[f.webkitRelativePath] = new Uint8Array(await f.arrayBuffer());
    const done = await store(folder, readEwFiles(files, SQL));
    await reload();
    setStatus(done);
  }

  /** Slides and verses by AI (DocumentSlides.tsx) from a library file: a document kept with its pages, or in Media, Documents. */
  async function aiFromFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    if (!blob) return setStatus(`"${path.split("/").pop()}" isn't on this computer yet`, "error");
    setAiDocument({ doc: { name: path.split("/").pop()!, bytes: await blob.arrayBuffer() } });
  }

  /** A kept document imported again: the import dialog asks what to make of it (DocumentImport.tsx). */
  async function importFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    if (!blob) return setStatus(`"${path.split("/").pop()}" isn't on this computer yet`, "error");
    const bytes = await blob.arrayBuffer();
    setDocuments((queue) => [...queue, { name: path.split("/").pop()!, bytes }]);
  }

  return {
    documents,
    setDocuments,
    importFiles,
    addDocumentSongs,
    importLyricSheets,
    aiFromFile,
    importFile,
    importProfile,
  };
}
