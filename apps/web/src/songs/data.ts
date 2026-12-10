// The songs page's data: the songs the server publishes for the page (api/public/songs), and the
// last of them fetched, kept on the phone so the page opens offline too.
import type { SongLink, SongSection } from "@presenter/core";

export interface PageSong {
  id: string;
  title: string;
  author: string;
  copyright: string;
  sections: SongSection[];
  links: SongLink[];
}

export interface SongsPage {
  account: string;
  collections: { id: string; title: string; songIds: string[] }[];
  songs: PageSong[];
}

/** The songs last fetched, and when. */
export interface Kept {
  page: SongsPage;
  at: number;
}

const KEPT = "presenter.songs-page";

/** The site's root (this page's base): the server's API is under it. */
const ROOT = new URL("./", document.baseURI);

export function loadKept(): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "null");
  } catch {
    return null;
  }
}

export type Fetched = { kept: Kept } | { missing: true };

/** The songs, from the server; kept for offline. Throws when the server can't be reached. */
export async function fetchSongs(): Promise<Fetched> {
  const res = await fetch(new URL("api/public/songs", ROOT));
  if (res.status === 404) return { missing: true };
  if (!res.ok) throw new Error(String(res.status));
  const kept = { page: (await res.json()) as SongsPage, at: Date.now() };
  localStorage.setItem(KEPT, JSON.stringify(kept));
  return { kept };
}

/** Text as searched: lower case, no punctuation, single spaces. */
export const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
