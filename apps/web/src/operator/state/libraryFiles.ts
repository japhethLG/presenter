// The library's files: their types, how a batch of them is stored, and which ones a presentation
// uses.
import type { Presentation } from "@presenter/core";
import { putFile, type StoredMedia } from "../../shared/data/store.ts";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  webp: "image/webp",
  avif: "image/avif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
export const mimeOf = (path: string) =>
  MIME[path.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
/** Pictures and videos the app can add: the ones browsers show. */
export const MEDIA_FILES = /\.(jpe?g|png|gif|bmp|svg|webp|avif|mp4|m4v|mov|webm)$/i;
/** A file is read whole to be stored; past this, a browser tab may run out of memory. */
export const MAX_MEDIA = 1024 ** 3;

/** Stores media files here and returns their records. */
export async function storeMedia(
  files: { path: string; bytes: Uint8Array }[],
): Promise<StoredMedia[]> {
  const out: StoredMedia[] = [];
  for (const m of files) {
    const type = mimeOf(m.path);
    out.push({ path: m.path, hash: await putFile(m.bytes, type), type, size: m.bytes.length });
  }
  return out;
}

/** A title as a file's name: without the characters file systems refuse. */
export const fileName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, "-");

/** Every library file a presentation shows or keeps: its pictures, its pages and its original. */
export const presentationFiles = (p: Presentation) => [
  ...p.slides.flatMap((s) => [
    ...s.images.map((i) => i.file),
    ...(s.page ? [s.page.file] : []),
    ...(s.drawn ? [s.drawn.file, s.drawn.thumb] : []),
    ...[s.background, ...s.texts.map((t) => t.box.fill)].flatMap((f) =>
      f && (f.kind === "image" || f.kind === "video") ? [f.file] : [],
    ),
  ]),
  ...(p.source ? [p.source] : []),
];
