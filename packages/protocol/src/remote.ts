// What a remote (apps/web/src/remote/) and the operator page presenting
// (apps/web/src/operator/remote/useRemoteHost.ts) say to each other, relayed by Presenter
// Companion on the local network (apps/companion/remote.ts) without its
// reading them (docs/remote.md). The operator page is the source of truth: it
// tells each remote what's on Live and Preview and in the schedule, answers
// what it asks for (the library, a search, a file), and carries out its
// commands, refusing one based on what has changed since.
import type { LiveTab, SlideContent, Theme } from "@presenter/core";

/** What the output shows: the live slide, black, nothing over the background, or the logo. */
export type OutputMode = "normal" | "black" | "clear" | "logo";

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
    /** Whether Previous and Next would do anything: false on the first slide of the schedule's first item, the last of its last (since 0.29; left out by an older operator page: both do). */
    canPrev?: boolean;
    canNext?: boolean;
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
  media?: {
    kind: "video" | "embed";
    controllable: boolean;
    playing: boolean;
    muted: boolean;
    at?: number;
    duration?: number;
    when?: number;
  };
  /** The output window is open. */
  output: boolean;
  /** For the speaker view (phase 4): the slide after the live one, the alerts on the output, the stage message, the countdown's end (ms since 1970). */
  next?: SlideContent | null;
  alerts: { message?: string; nursery?: string };
  stageMessage?: string;
  timerEndsAt?: number;
}

/** Something to preview: of the schedule, or of the library. */
export type RemoteItem =
  | { schedule: string }
  | { song: string }
  | { scripture: { bible: string; passage: string } }
  | { media: string }
  | { presentation: string };

export type RemoteCommand =
  | { cmd: "next" | "prev"; at?: { itemId: string; index: number } }
  | { cmd: "black" | "clear" | "logo" | "back" }
  | { cmd: "tab"; tab: LiveTab }
  | { cmd: "live-slide"; itemId: string; index: number }
  | { cmd: "preview"; item: RemoteItem; index?: number }
  | { cmd: "preview-slide"; itemId: string; index: number }
  | { cmd: "go-live"; itemId: string; index: number }
  /** Something of the schedule or the library straight to the output, from its first slide (a row's play button). */
  | { cmd: "live-item"; item: RemoteItem; index?: number }
  | { cmd: "media"; action: "play" | "pause" | "start" | "mute" | "sound" }
  | { cmd: "media"; action: "seek"; to: number }
  /** Alerts on the output (phase 4): a message, a nursery number; absent, taken off. */
  | { cmd: "alert"; message?: string; nursery?: string }
  /** For the stage display: a message, a countdown of so many minutes (0: off). */
  | { cmd: "stage"; message?: string; minutes?: number };

export type RemoteAsk =
  | { what: "library" }
  | { what: "song-search"; q: string }
  | { what: "scripture"; bible: string; text: string }
  | { what: "file"; path: string };

export interface RemoteLibrary {
  songs: { id: string; title: string; author?: string }[];
  /** `books`: their names, in order, for completing a reference typed on the remote (since 0.29). */
  bibles: { id: string; name: string; books?: string[] }[];
  defaultBible?: string;
  presentations: { id: string; title: string }[];
  media: string[];
}

/** A remote, to the operator page. */
export type FromRemote =
  /** First, and again when the companion says so: who it is (a device token, or a pairing code from the QR code). */
  | { t: "hello"; v: number; device?: string; pair?: string; name: string }
  | ({ t: "cmd"; id: number } & RemoteCommand)
  | ({ t: "get"; id: number } & RemoteAsk);

/** The operator page, to a remote. */
export type ToRemote =
  /** Let in: its device (and, paired just now, the token to keep). */
  | {
      t: "welcome";
      v: number;
      device: { id: string; name: string; token?: string };
      /** What the computer it controls is called. */
      computer?: string;
      /** Both ways to this computer: its addresses on the local network, and the online relay (its server and session). */
      via: { lan?: string[]; online?: { server: string; session: string } };
    }
  /** Not let in: why; `code`: it may pair by the code shown on the presenting computer; `reload`: another version. */
  | { t: "denied"; why: string; reload?: boolean; code?: boolean }
  | RemoteState
  /** A command carried out, or why not. */
  | { t: "done"; id: number; ok: boolean; why?: string }
  /** What was asked for; a file comes as the binary message after (`size` bytes). */
  | {
      t: "answer";
      id: number;
      ok: boolean;
      why?: string;
      data?: unknown;
      type?: string;
      size?: number;
    }
  /** The relay's (the companion's remote.js, the server's remote-relay.ts): the page presenting changed, or came back; say hello again. */
  | { t: "again" }
  /** The server's relay: that computer isn't connected online now (it may come back). */
  | { t: "offline" };
