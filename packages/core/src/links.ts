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
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".")
      ? url.href
      : null;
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
    if (!url)
      return {
        links: out,
        problem: `"${l.url.trim() || l.label.trim()}" is not a web address (http or https)`,
      };
    out.push({ label: l.label.trim(), url });
  }
  return { links: out };
}

// ---- links played on the output: videos and pages from other sites

/** How a link is shown on the output, and whether the operator can play and pause it. */
export interface Embed {
  /** "YouTube", "Vimeo"… or the host. */
  site: string;
  /** The address of the player (or the page) put in a frame on the output. */
  src: string;
  /** A still picture of it, for Preview, Live and the library; absent when the site has none to link to. */
  thumbnail?: string;
  /** Which messages its player takes: play and pause from the operator; null when it can only be shown. */
  control: "youtube" | "vimeo" | null;
  /** A page (not a known video site): many sites refuse to be shown in a frame. */
  page?: boolean;
}

const YOUTUBE_ID = /^[\w-]{11}$/;

/**
 * What a link would show on the output: a video site's player (YouTube,
 * Vimeo, Facebook, Dailymotion, TikTok, Google Drive), or else the page
 * itself. Null for an address that isn't http or https.
 */
export function embedOf(link: string): Embed | null {
  const href = cleanUrl(link);
  if (!href) return null;
  const url = new URL(href);
  const host = url.hostname.replace(/^(www\.|m\.)/, "");
  const site = linkSite(href);
  const path = url.pathname.split("/").filter(Boolean);
  if (
    host === "youtube.com" ||
    host === "youtu.be" ||
    host === "youtube-nocookie.com" ||
    host === "music.youtube.com"
  ) {
    const id =
      host === "youtu.be"
        ? path[0]
        : (url.searchParams.get("v") ??
          (["embed", "shorts", "live", "v"].includes(path[0] ?? "") ? path[1] : undefined));
    if (id && YOUTUBE_ID.test(id)) {
      const start = Number.parseInt(
        url.searchParams.get("t") ?? url.searchParams.get("start") ?? "",
        10,
      );
      return {
        site: "YouTube",
        src: `https://www.youtube.com/embed/${id}?enablejsapi=1&autoplay=1&controls=0&rel=0&playsinline=1&iv_load_policy=3${start > 0 ? `&start=${start}` : ""}`,
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        control: "youtube",
      };
    }
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = path.find((p) => /^\d+$/.test(p));
    if (id)
      return {
        site: "Vimeo",
        src: `https://player.vimeo.com/video/${id}?autoplay=1&controls=0&title=0&byline=0&portrait=0`,
        control: "vimeo",
      };
  }
  if (host.endsWith("facebook.com") || host === "fb.watch")
    return {
      site: "Facebook",
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(href)}&show_text=false&autoplay=true&allowfullscreen=true`,
      control: null,
    };
  if (host === "dailymotion.com" || host === "dai.ly") {
    const id =
      host === "dai.ly" ? path[0] : path[0] === "video" ? path[1]?.split("_")[0] : undefined;
    if (id)
      return {
        site: "Dailymotion",
        src: `https://www.dailymotion.com/embed/video/${id}?autoplay=1&ui-start-screen-info=0`,
        thumbnail: `https://www.dailymotion.com/thumbnail/video/${id}`,
        control: null,
      };
  }
  if (host.endsWith("tiktok.com")) {
    const id = path[path.indexOf("video") + 1];
    if (path.includes("video") && id && /^\d+$/.test(id))
      return {
        site: "TikTok",
        src: `https://www.tiktok.com/player/v1/${id}?autoplay=1&controls=0`,
        control: null,
      };
  }
  if (host === "drive.google.com") {
    const id = path[0] === "file" && path[1] === "d" ? path[2] : url.searchParams.get("id");
    if (id)
      return {
        site: "Google Drive",
        src: `https://drive.google.com/file/d/${id}/preview`,
        control: null,
      };
  }
  return { site, src: href, control: null, page: true };
}

/** Whether a link is to a picture or video file, to download into the library rather than show from its site. */
export const isMediaFileLink = (link: string) => {
  const href = cleanUrl(link);
  return Boolean(
    href && /\.(jpe?g|png|gif|bmp|svg|webp|avif|mp4|m4v|mov|webm)$/i.test(new URL(href).pathname),
  );
};
