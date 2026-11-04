// What a remote (src/remote/) and the operator page presenting
// (operator/useRemoteHost.ts) say to each other, relayed by Presenter
// Companion on the local network (apps/companion/remote.js) without its
// reading them (docs/remote.md). The operator page is the source of truth: it
// tells each remote what's on Live and Preview and in the schedule, answers
// what it asks for (the library, a search, a file), and carries out its
// commands, refusing one based on what has changed since.
import type { LiveTab, SlideContent, Theme } from "@ewport/core";
import type { OutputMode } from "../platform.ts";

/** Changed when either side's messages change: a remote of another version is told to reload. */
export const PROTOCOL = 1;

/** A panel's slides (Live's or Preview's) and how they look; sent again only when they change (`key`). */
export interface RemoteSlides {
  key: string;
  slides?: SlideContent[];
  theme?: Theme | null;
}

export interface RemoteState {
  t: "state";
  /** The schedule open. */
  schedule: { title: string; items: { id: string; title: string; type: string }[] };
  live: null | {
    itemId: string;
    title: string;
    index: number;
    tab?: LiveTab;
    slides: RemoteSlides;
  };
  /** Live's tabs (Words, Presentations, Media), in order: what each shows, and which is on the output. */
  tabs: { tab: LiveTab; title: string; item?: string; active: boolean }[];
  /** Back goes to (the tab on the output before). */
  back?: string;
  mode: OutputMode;
  logo?: string;
  preview: null | {
    itemId: string;
    title: string;
    index: number;
    inSchedule: boolean;
    slides: RemoteSlides;
  };
  /** A live video's playback (MediaPlayback.ts). */
  media?: { kind: "video" | "embed"; controllable: boolean; playing: boolean; muted: boolean; at?: number; duration?: number; when?: number };
  /** The output window is open. */
  output: boolean;
}

/** Something to preview: of the schedule, or of the library. */
export type RemoteItem = { schedule: string } | { song: string } | { scripture: { bible: string; passage: string } } | { media: string } | { presentation: string };

export type RemoteCommand =
  | { cmd: "next" | "prev"; at?: { itemId: string; index: number } }
  | { cmd: "black" | "clear" | "logo" | "back" }
  | { cmd: "tab"; tab: LiveTab }
  | { cmd: "live-slide"; itemId: string; index: number }
  | { cmd: "preview"; item: RemoteItem; index?: number }
  | { cmd: "preview-slide"; itemId: string; index: number }
  | { cmd: "go-live"; itemId: string; index: number }
  | { cmd: "media"; action: "play" | "pause" | "start" | "mute" | "sound" }
  | { cmd: "media"; action: "seek"; to: number };

export type RemoteAsk = { what: "library" } | { what: "song-search"; q: string } | { what: "scripture"; bible: string; text: string } | { what: "file"; path: string };

export interface RemoteLibrary {
  songs: { id: string; title: string; author?: string }[];
  bibles: { id: string; name: string }[];
  defaultBible?: string;
  presentations: { id: string; title: string }[];
  media: string[];
}

/** A remote, to the operator page. */
export type FromRemote =
  /** First, and again when the companion says so: who it is (a device token, or a pairing code from the QR code). */
  { t: "hello"; v: number; device?: string; pair?: string; name: string } | ({ t: "cmd"; id: number } & RemoteCommand) | ({ t: "get"; id: number } & RemoteAsk);

/** The operator page, to a remote. */
export type ToRemote =
  /** Let in: its device (and, paired just now, the token to keep). */
  | { t: "welcome"; v: number; device: { id: string; name: string; token?: string } }
  | { t: "denied"; why: string; reload?: boolean }
  | RemoteState
  /** A command carried out, or why not. */
  | { t: "done"; id: number; ok: boolean; why?: string }
  /** What was asked for; a file comes as the binary message after (`size` bytes). */
  | { t: "answer"; id: number; ok: boolean; why?: string; data?: unknown; type?: string; size?: number }
  /** The companion's (remote.js): the page presenting changed; say hello again. */
  | { t: "again" };
