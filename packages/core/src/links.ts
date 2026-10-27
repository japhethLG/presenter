import type { SongLink } from "./model.ts";

// Links on songs: a recording, a rehearsal track, a chord chart.

const SITES: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)(facebook\.com|fb\.watch)$/, "Facebook"],
  [/(^|\.)vimeo\.com$/, "Vimeo"],
  [/(^|\.)drive\.google\.com$/, "Google Drive"],
  [/(^|\.)docs\.google\.com$/, "Google Docs"],
  [/(^|\.)dailymotion\.com$/, "Dailymotion"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)spotify\.com$/, "Spotify"],
  [/(^|\.)dropbox\.com$/, "Dropbox"],
];

/** A web address as typed, made whole ("youtu.be/x" → "https://youtu.be/x"); null unless it is http or https. */
export function cleanUrl(typed: string): string | null {
  const t = typed.trim();
  if (!t) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/** The site's name ("YouTube"), else its host without "www.". */
export function linkSite(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return SITES.find(([re]) => re.test(host))?.[1] ?? host;
}

/** What a link is called: its label, else its site. */
export const linkName = (link: SongLink) => link.label.trim() || linkSite(link.url);

/** Links as typed, made whole; rows left empty are dropped. Returns the problem when an address isn't a web address. */
export function cleanLinks(links: SongLink[]): { links: SongLink[]; problem?: string } {
  const out: SongLink[] = [];
  for (const l of links) {
    if (!l.url.trim() && !l.label.trim()) continue;
    const url = cleanUrl(l.url);
    if (!url) return { links: out, problem: `"${l.url.trim() || l.label.trim()}" is not a web address (http or https)` };
    out.push({ label: l.label.trim(), url });
  }
  return { links: out };
}
