import type { Song } from "@presenter/core";

/** Text as search compares it: lower case, without punctuation ("holy holy" finds "Holy, Holy, Holy"). */
export const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** A song's tags: EasyWorship keeps them as one line, separated by commas or semicolons. */
export const tagsOf = (song: Song) =>
  song.tags
    .split(/[,;]/)
    .map((t) => t.trim())
    .filter(Boolean);
