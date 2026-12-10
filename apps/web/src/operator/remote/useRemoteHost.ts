// The remote's host (docs/remote.md): the operator page presenting, through
// Presenter Companion on this computer, which relays phones, tablets and
// laptops on the local network to it (apps/companion/remote.js). This page
// decides who may connect, tells each remote what's on Live and Preview and
// in the schedule, answers what it asks (the library, a search, a picture),
// and carries out its commands as its own buttons would.
//
// Who may: a device paired by the QR code, or by the same 6-digit code typed
// on it (each code good for ten minutes; five wrong ones from one address
// shut it out for five), which is then given a token of its own to keep. The tokens are
// kept in the account's library as hashes, one record per device (the
// remoteDevices store), so every computer of the account knows the same
// devices, and each can be removed. And a
// device signed in to the same account, without pairing (online only: the
// server says so).
//
// Two ways in (phase 3): the local network, through the companion; and
// online, through the account's server (apps/server/src/remote-relay.ts), for a
// device that can't reach this computer, or loses it. This page holds both
// whenever it can, so a remote that falls back online finds it there.
import {
  type EwBible,
  embedOf,
  formatRef,
  LIVE_TAB_TITLES,
  liveTabs,
  parsePassage,
  passageRef,
  type ScheduleItem,
  type Song,
  searchText,
  VerseSearch,
} from "@presenter/core";
import {
  type FromRemote,
  PROTOCOL,
  type RemoteCommand,
  type RemoteItem,
  type RemoteLibrary,
  type RemoteSlides,
  type RemoteState,
  type ToRemote,
} from "@presenter/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  device,
  doc,
  docs,
  putDoc,
  type RemoteDevice,
  saveDevice,
} from "../../shared/data/store.ts";
import { account, isDesktop, onRemoteChange } from "../../shared/data/sync.ts";
import { companionBase, companionStatus } from "../../shared/platform/companion.ts";
import { mediaUrl } from "../../shared/platform/platform.ts";
import type { Operator } from "../state/useOperator.ts";

/** How long a pairing code (in the QR code, or typed) lets a device in. */
const PAIR_MS = 10 * 60_000;
/** Wrong codes from one address before it's shut out, and for how long. */
const WRONG_CODES = 5;
const SHUT_OUT_MS = 5 * 60_000;
/** A 6-digit code, from the computer's random numbers (none starting with 0, to read and type easily). */
const newCode = () => String(100_000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900_000));

export type RemoteHostStatus =
  | { phase: "off" }
  | { phase: "starting" }
  /** No Presenter Companion here, or one from before the remote. */
  | { phase: "no-companion" }
  | { phase: "old-companion" }
  /** Another operator page on this computer (the desktop app, another browser) is the one the companion relays to. */
  | { phase: "elsewhere" }
  | { phase: "ready"; urls: string[]; local?: string }
  | { phase: "error"; why: string };

/** How a remote reached this page: the local network (the companion) or online (the account's server). */
export type Via = "lan" | "online";
/** The online relay, as this page holds it. */
export type OnlineStatus =
  | { phase: "off" }
  | { phase: "signed-out" }
  | { phase: "connecting" }
  | { phase: "ready"; url: string };

export interface ConnectedRemote {
  key: string;
  via: Via;
  conn: number;
  name: string;
  address: string;
  device?: string;
}

/** What a computer is called before the companion says or it's renamed: "Mac (desktop app)", "Windows computer (browser)". */
function guessComputer() {
  const ua = navigator.userAgent;
  const kind = /Macintosh/.test(ua)
    ? "Mac"
    : /Windows/.test(ua)
      ? "Windows computer"
      : /Linux/.test(ua)
        ? "Linux computer"
        : "Computer";
  return `${kind} (${isDesktop ? "desktop app" : "browser"})`;
}

/** The paired devices (the account's, synced), oldest first. */
const pairedDevices = () => docs("remoteDevices").sort((a, b) => a.paired - b.paired);

const randomText = (bytes: number) =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const sha256 = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
/** A short, sure-to-differ key for a panel's slides: sent again only when it changes. */
function keyOf(...parts: unknown[]): string {
  const s = JSON.stringify(parts);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${(h >>> 0).toString(36)}${s.length.toString(36)}`;
}
const plain = (s: string) => searchText(s).trim();

/** Each Bible's verses, ready to search by their words, made the first time asked. */
const searches = new WeakMap<EwBible, VerseSearch>();
const searchOf = (bible: EwBible) => {
  let s = searches.get(bible);
  if (!s) {
    s = new VerseSearch(bible.books.flatMap((b) => bible.bookVerses(b.number)));
    searches.set(bible, s);
  }
  return s;
};

interface Remote extends ConnectedRemote {
  welcomed: boolean;
  /** Signed in to this account (the server says so): let in without pairing. */
  signedIn: boolean;
  /** The slides last sent it, by panel: sent again only when changed. */
  sent: { live?: string; preview?: string };
}

export function useRemoteHost(op: Operator) {
  const [on, setOn] = useState(() => Boolean(device().remoteOn) && !op.planner);
  const [status, setStatus] = useState<RemoteHostStatus>({ phase: on ? "starting" : "off" });
  const [connected, setConnected] = useState<ConnectedRemote[]>([]);
  const [code, setCode] = useState(newCode);
  /** Wrong codes, by address: how many in a row, and until when it's shut out. */
  const wrong = useRef(new Map<string, { n: number; until: number }>());
  const codes = useRef<{ code: string; until: number }[]>([]);
  const sockets = useRef<Record<Via, WebSocket | null>>({ lan: null, online: null });
  const remotes = useRef(new Map<string, Remote>());
  const [online, setOnline] = useState<OnlineStatus>({ phase: "off" });
  /** What this computer is called to a remote choosing between the account's computers: as renamed here, else as the companion says, else a guess. */
  const [named, setNamed] = useState(() => device().computerName);
  const [companionName, setCompanionName] = useState<string>();
  const computer = named || companionName || guessComputer();
  const computerRef = useRef(computer);
  computerRef.current = computer;
  const renameComputer = (name: string) => {
    const n = name.trim().slice(0, 60) || undefined;
    saveDevice({ ...device(), computerName: n });
    setNamed(n);
  };
  /** This computer's id with the online relay: the same each time, so a paired remote finds it again. */
  const session = useRef(device().remoteSession ?? "");
  if (!session.current) {
    session.current = randomText(12);
    saveDevice({ ...device(), remoteSession: session.current });
  }
  /** Both ways in, as a remote is told them (to switch). */
  const lanUrls = useRef<string[]>([]);
  const opRef = useRef(op);
  opRef.current = op;

  /** The paired devices (the account's, synced), oldest first. */
  const [devices, setDevices] = useState<RemoteDevice[]>(pairedDevices);
  const saveRemoteDevice = (d: RemoteDevice) => {
    putDoc("remoteDevices", d.id, d);
    setDevices(pairedDevices());
  };
  useEffect(
    () =>
      onRemoteChange((stores) => void (stores.has("remoteDevices") && setDevices(pairedDevices()))),
    [],
  );
  // before 0.26.5 they were one list in the settings: moved, once, by the first computer to see it (a device's newer "last seen" kept)
  useEffect(() => {
    const old = op.settings.remoteDevices;
    if (!old) return;
    for (const d of old) {
      const kept = doc("remoteDevices", d.id);
      if (!kept || (d.seen ?? 0) > (kept.seen ?? 0)) putDoc("remoteDevices", d.id, d);
    }
    op.saveSettings({ ...op.settings, remoteDevices: undefined });
    setDevices(pairedDevices());
  }, [op.settings.remoteDevices]); // eslint-disable-line react-hooks/exhaustive-deps

  /** When the code showing changes for the next. */
  const [codeChanges, setCodeChanges] = useState(() => Date.now() + PAIR_MS / 2);
  // a fresh pairing code every ten minutes; the one before still good for its ten
  useEffect(() => {
    if (!on) return;
    setCodeChanges(Date.now() + PAIR_MS / 2);
    codes.current = [
      ...codes.current.filter((c) => c.until > Date.now()),
      { code, until: Date.now() + PAIR_MS },
    ];
    const t = setTimeout(() => setCode(newCode()), PAIR_MS / 2);
    return () => clearTimeout(t);
  }, [on, code]);

  const socketOf = (r: { via: Via }) => {
    const s = sockets.current[r.via];
    return s?.readyState === WebSocket.OPEN ? s : null;
  };
  const send = (r: { via: Via; conn: number }, msg: ToRemote) =>
    socketOf(r)?.send(JSON.stringify({ t: "to", conn: r.conn, msg }));
  const sendFile = (r: { via: Via; conn: number }, msg: ToRemote, bytes: ArrayBuffer) => {
    const s = socketOf(r);
    if (!s) return;
    send(r, msg);
    s.send(JSON.stringify({ t: "bin", conn: r.conn }));
    s.send(bytes);
  };
  const drop = (r: { via: Via; conn: number }) =>
    socketOf(r)?.send(JSON.stringify({ t: "drop", conn: r.conn }));
  const listConnected = () =>
    setConnected(
      [...remotes.current.values()]
        .filter((r) => r.welcomed)
        .map(({ key, via, conn, name, address, device }) => ({
          key,
          via,
          conn,
          name,
          address,
          device,
        })),
    );

  // ---- what's shown, for the remotes

  /** The state as each remote is told it: slides only to those that haven't them yet. */
  const state = useCallback((): { full: RemoteState; light: string } => {
    const op = opRef.current;
    const live = op.live;
    const preview = op.preview;
    const liveSlides: RemoteSlides | undefined = live
      ? {
          key: keyOf(live.item.id, op.liveSlides, op.liveState.theme),
          slides: op.liveSlides,
          theme: op.liveState.theme,
        }
      : undefined;
    const previewTheme = preview ? op.themeOf(preview.item) : null;
    const previewSlides: RemoteSlides | undefined = preview
      ? {
          key: keyOf(preview.item.id, preview.item.title, op.previewSlides, previewTheme),
          slides: op.previewSlides,
          theme: previewTheme,
        }
      : undefined;
    const media = op.liveMedia
      ? {
          kind: op.liveMedia.kind,
          controllable:
            op.liveMedia.kind === "video" || Boolean(embedOf(op.liveMedia.key)?.control),
          playing: op.mediaPlaying,
          muted: op.mediaReport?.muted ?? op.mediaMuted,
          ...(op.mediaReport
            ? {
                at: op.mediaReport.at,
                duration: op.mediaReport.duration,
                when: op.mediaReport.when,
              }
            : {}),
        }
      : undefined;
    const full: RemoteState = {
      t: "state",
      schedule: {
        title: op.schedule.title,
        items: op.schedule.items.map((x) => ({ id: x.id, title: x.title, type: x.type })),
      },
      live:
        live && liveSlides
          ? {
              itemId: live.item.id,
              title: live.item.title,
              index: live.index,
              tab: op.tabs.active ?? undefined,
              slides: liveSlides,
              canPrev: op.canStep(-1),
              canNext: op.canStep(1),
            }
          : null,
      tabs: liveTabs(op.grouping).map((tab) => ({
        tab,
        title: LIVE_TAB_TITLES[tab],
        item: op.tabs.shown[tab]?.item.title,
        active: op.tabs.active === tab,
      })),
      back: op.backTo?.item.title,
      mode: op.mode,
      logo: op.settings.logo,
      preview:
        preview && previewSlides
          ? {
              itemId: preview.item.id,
              title: preview.item.title,
              index: preview.index,
              inSchedule: op.schedule.items.some((x) => x.id === preview.item.id),
              slides: previewSlides,
            }
          : null,
      media,
      output: Boolean(op.openWindows.output),
      next: op.liveState.next ?? null,
      alerts: op.alerts,
      stageMessage: op.stageMessage || undefined,
      timerEndsAt: op.timerEndsAt,
    };
    const light = JSON.stringify({
      ...full,
      live: full.live && { ...full.live, slides: full.live.slides.key },
      preview: full.preview && { ...full.preview, slides: full.preview.slides.key },
    });
    return { full, light };
  }, []);

  /** The state to one remote: the panels' slides left out where it has them already. */
  const tell = useCallback((r: Remote, full: RemoteState) => {
    const strip = (s: RemoteSlides, was: string | undefined): RemoteSlides =>
      s.key === was ? { key: s.key } : s;
    const msg: RemoteState = {
      ...full,
      live: full.live && { ...full.live, slides: strip(full.live.slides, r.sent.live) },
      preview: full.preview && {
        ...full.preview,
        slides: strip(full.preview.slides, r.sent.preview),
      },
    };
    r.sent = { live: full.live?.slides.key, preview: full.preview?.slides.key };
    send(r, msg);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lastLight = useRef("");
  useEffect(() => {
    if (!remotes.current.size) return;
    const { full, light } = state();
    if (light === lastLight.current) return;
    lastLight.current = light;
    for (const r of remotes.current.values()) if (r.welcomed) tell(r, full);
  });

  // ---- what they ask, and what they do

  async function hello(r: Remote, m: Extract<FromRemote, { t: "hello" }>) {
    if (m.v !== PROTOCOL)
      return send(r, {
        t: "denied",
        why: "This remote is another version than Presenter: reload it.",
        reload: true,
      });
    r.name = String(m.name || "A device").slice(0, 60);
    // signed in to this account (online: the server checked): in, unpaired
    if (r.signedIn) {
      r.device = undefined;
      r.name = `${r.name} (signed in)`;
      return welcome(r);
    }
    const devices = docs("remoteDevices");
    if (m.device) {
      const hash = await sha256(m.device);
      const known = devices.find((d) => d.hash === hash);
      if (known) {
        r.device = known.id;
        r.name = known.name;
        // when it was last seen, once a day at most (each change syncs)
        if (!known.seen || Date.now() - known.seen > 86_400_000)
          saveRemoteDevice({ ...known, seen: Date.now() });
        return welcome(r);
      }
    }
    // a code: from the QR code, or typed (spaces left out); five wrong from one address shut it out a while
    const pair = m.pair?.replace(/\D/g, "");
    const at = r.address.replace(/^::ffff:/, "");
    const tries = wrong.current.get(at);
    if (pair && tries && tries.until > Date.now()) {
      send(r, {
        t: "denied",
        why: "Too many wrong codes: try again in a few minutes.",
        code: true,
      });
      return drop(r);
    }
    if (pair && codes.current.some((c) => c.code === pair && c.until > Date.now())) {
      wrong.current.delete(at);
      const token = randomText(24);
      const id = crypto.randomUUID();
      r.device = id;
      saveRemoteDevice({
        id,
        name: r.name,
        hash: await sha256(token),
        paired: Date.now(),
        seen: Date.now(),
      });
      return welcome(r, token);
    }
    if (pair) {
      const n = (tries?.n ?? 0) + 1;
      wrong.current.set(
        at,
        n >= WRONG_CODES ? { n: 0, until: Date.now() + SHUT_OUT_MS } : { n, until: 0 },
      );
    }
    send(r, {
      t: "denied",
      why: pair
        ? "That isn't the code on the presenting computer now: look again (it changes every few minutes)."
        : "This device isn't paired yet.",
      code: true,
    });
    drop(r);
  }

  function welcome(r: Remote, token?: string) {
    r.welcomed = true;
    r.sent = {};
    const a = account();
    send(r, {
      t: "welcome",
      v: PROTOCOL,
      device: { id: r.device ?? "account", name: r.name, ...(token ? { token } : {}) },
      computer: computerRef.current,
      via: {
        lan: lanUrls.current.length ? lanUrls.current : undefined,
        online:
          a && sockets.current.online ? { server: a.server, session: session.current } : undefined,
      },
    });
    tell(r, state().full);
    listConnected();
  }

  function itemOf(item: RemoteItem) {
    const op = opRef.current;
    if ("schedule" in item) return op.schedule.items.find((x) => x.id === item.schedule);
    if ("song" in item) {
      const s = op.songs.find((x) => x.id === item.song);
      return s && { id: "library", type: "song" as const, songId: s.id, title: s.title };
    }
    if ("scripture" in item) {
      const bible = op.bibles.get(item.scripture.bible);
      const p = bible && parsePassage(item.scripture.passage, bible.books);
      if (!bible || !p) return undefined;
      const ref = passageRef(p, bible.books);
      return {
        id: "library",
        type: "scripture" as const,
        bibleId: bible.abbrev,
        passage: ref,
        title: `${ref} (${bible.abbrev})`,
      };
    }
    if ("media" in item)
      return op.media.includes(item.media)
        ? {
            id: "library",
            type: "media" as const,
            path: item.media,
            title: item.media.split("/").pop() ?? item.media,
          }
        : undefined;
    const p = op.presentations.find((x) => x.id === item.presentation);
    return (
      p && { id: "library", type: "presentation" as const, presentationId: p.id, title: p.title }
    );
  }

  /** A command, as the operator's own buttons would carry it out; refused if what it was based on has changed. */
  function command(c: RemoteCommand): string | undefined {
    const op = opRef.current;
    const live = op.live;
    switch (c.cmd) {
      case "next":
      case "prev":
        if (!live) return "Nothing is live.";
        if (c.at && (c.at.itemId !== live.item.id || c.at.index !== live.index))
          return "Live had moved on: shown as it is now.";
        op.step(c.cmd === "next" ? 1 : -1);
        return;
      case "black":
      case "clear":
      case "logo":
        op.toggle(c.cmd);
        return;
      case "back":
        if (!op.backTo) return "Nothing to go back to.";
        op.back();
        return;
      case "tab":
        if (!op.tabs.shown[c.tab]) return "Nothing in that tab.";
        op.switchTab(c.tab);
        return;
      case "live-slide":
        if (!live || live.item.id !== c.itemId) return "Live had moved on: shown as it is now.";
        op.setLive({ ...live, index: Math.max(0, Math.min(c.index, op.liveSlides.length - 1)) });
        return;
      case "preview": {
        const item = itemOf(c.item);
        if (!item) return "It isn't there any more.";
        op.setPreview({ item: item as ScheduleItem, index: c.index ?? 0 });
        return;
      }
      case "live-item": {
        const item = itemOf(c.item);
        if (!item) return "It isn't there any more.";
        op.goLive(item as ScheduleItem, c.index ?? 0);
        return;
      }
      case "preview-slide":
        if (!op.preview || op.preview.item.id !== c.itemId)
          return "Preview had changed: shown as it is now.";
        op.setPreview({ ...op.preview, index: c.index });
        return;
      case "go-live":
        if (!op.preview || op.preview.item.id !== c.itemId)
          return "Preview had changed: shown as it is now.";
        op.goLive(op.preview.item, Math.max(0, Math.min(c.index, op.previewSlides.length - 1)));
        return;
      case "media":
        if (!op.liveMedia) return "No video is live.";
        if (c.action === "play" || c.action === "pause") op.setMediaPlaying(c.action === "play");
        else if (c.action === "start") {
          op.seekMedia(0);
          op.setMediaPlaying(true);
        } else if (c.action === "seek") op.seekMedia(c.to);
        else if (c.action === "mute") op.setMediaMuted(true);
        else op.askSound();
        return;
      case "alert":
        op.setAlerts({
          message: c.message?.trim() || undefined,
          nursery: c.nursery?.trim() || undefined,
        });
        return;
      case "stage":
        if (c.message !== undefined) op.setStageMessage(c.message.trim());
        if (c.minutes !== undefined)
          op.setTimerEndsAt(c.minutes > 0 ? Date.now() + c.minutes * 60_000 : undefined);
        return;
    }
  }

  async function answer(r: Remote, m: Extract<FromRemote, { t: "get" }>) {
    const op = opRef.current;
    const reply = (data: unknown) => send(r, { t: "answer", id: m.id, ok: true, data });
    if (m.what === "library") {
      const library: RemoteLibrary = {
        songs: [...op.songs]
          .sort((a, b) => a.title.localeCompare(b.title))
          .map((s) => ({ id: s.id, title: s.title, author: s.author || undefined })),
        bibles: [...op.bibles.values()].map((b) => ({
          id: b.abbrev,
          name: b.name,
          books: b.books.map((x) => x.name),
        })),
        defaultBible: op.defaultBible,
        presentations: op.presentations.map((p) => ({ id: p.id, title: p.title })),
        media: op.media,
      };
      return reply(library);
    }
    if (m.what === "song-search") {
      const q = plain(m.q);
      if (!q) return reply([]);
      const words = (s: Song) => s.sections.some((x) => x.lines.some((l) => plain(l).includes(q)));
      return reply(op.songs.filter((s) => plain(s.title).includes(q) || words(s)).map((s) => s.id));
    }
    if (m.what === "scripture") {
      const bible = op.bibles.get(m.bible);
      if (!bible)
        return send(r, {
          t: "answer",
          id: m.id,
          ok: false,
          why: "That Bible isn't in the library.",
        });
      const p = parsePassage(m.text, bible.books);
      if (p) return reply({ passage: passageRef(p, bible.books) });
      if (!/\p{L}{3}/u.test(m.text)) return reply({ found: [], total: 0 });
      const { found, total } = searchOf(bible).find(m.text, 30);
      return reply({
        found: found.map(({ verse: v }) => ({ ref: formatRef(v, bible.books), text: v.text })),
        total,
      });
    }
    if (m.what === "file") {
      const url = await mediaUrl(m.path);
      if (!url) return send(r, { t: "answer", id: m.id, ok: false, why: "Not in the library." });
      const blob = await (await fetch(url)).blob();
      return sendFile(
        r,
        { t: "answer", id: m.id, ok: true, type: blob.type, size: blob.size },
        await blob.arrayBuffer(),
      );
    }
  }

  function fromRemote(via: Via, conn: number, m: FromRemote) {
    const r = remotes.current.get(`${via}:${conn}`);
    if (!r || !m || typeof m !== "object") return;
    if (m.t === "hello") return void hello(r, m);
    if (!r.welcomed) return;
    if (m.t === "cmd") {
      const why = command(m);
      send(r, { t: "done", id: m.id, ok: !why, why });
      // refused: the remote is shown where things are now
      if (why) tell(r, state().full);
    } else if (m.t === "get")
      void answer(r, m).catch((e) =>
        send(r, { t: "answer", id: m.id, ok: false, why: String((e as Error).message ?? e) }),
      );
  }
  /** What the two relays tell this page alike: a remote connected, gone, or saying something. */
  function relayed(via: Via, m: { t: string; [k: string]: unknown }) {
    const conn = m.conn as number;
    const key = `${via}:${conn}`;
    if (m.t === "open")
      remotes.current.set(key, {
        key,
        via,
        conn,
        address: String(m.address ?? ""),
        name: "",
        welcomed: false,
        signedIn: via === "online" && Boolean(m.signedIn),
        sent: {},
      });
    else if (m.t === "gone") {
      remotes.current.delete(key);
      listConnected();
    } else if (m.t === "from") fromRemote(via, conn, m.msg as FromRemote);
  }
  const forget = (via: Via) => {
    for (const [k, r] of remotes.current) if (r.via === via) remotes.current.delete(k);
    listConnected();
  };

  // ---- the companion

  /**
   * The remote page's files, for the companion to serve: this build's (remote-files.json), fetched
   * from where this page came from. The page is the site's one page, index.html (`from`), marked
   * as the companion's, so it is the remote at "/" (shared/routing/paths.ts onCompanion).
   */
  async function uploadFiles(socket: WebSocket) {
    const list = (await (await fetch("./remote-files.json")).json()) as {
      version: string;
      files: { path: string; from?: string; type: string }[];
    };
    const bodies = await Promise.all(
      list.files.map(async (f) => {
        const res = await fetch(`.${f.from ?? f.path}`);
        if (!f.from) return res.arrayBuffer();
        const page = (await res.text()).replace("<html", '<html data-page="remote"');
        return new TextEncoder().encode(page).buffer;
      }),
    );
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ t: "files", version: list.version, files: list.files }));
    for (const b of bodies) socket.send(b);
  }

  const hostInfo = (claim = false) => ({
    t: "host",
    on: true,
    output: Boolean(opRef.current.openWindows.output),
    name: isDesktop ? "The desktop app" : "A browser",
    claim,
  });

  // connected while on and presenting (another window of this browser presents: it is the one)
  const presenting = op.presenting && !op.planner;
  useEffect(() => {
    if (!on || !presenting) {
      setStatus({ phase: on ? "elsewhere" : "off" });
      return;
    }
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = async () => {
      setStatus({ phase: "starting" });
      const s = await companionStatus(1500);
      if (stopped) return;
      if (!s) {
        setStatus({ phase: "no-companion" });
        retry = setTimeout(connect, 5000);
        return;
      }
      if (!s.remote?.lan) return setStatus({ phase: "old-companion" });
      const socket = new WebSocket(`${(await companionBase()).replace(/^http/, "ws")}/remote-host`);
      socket.binaryType = "arraybuffer";
      sockets.current.lan = socket;
      socket.onopen = () => socket.send(JSON.stringify(hostInfo(true)));
      socket.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
        if (typeof e.data !== "string") return;
        const m = JSON.parse(e.data) as { t: string; [k: string]: unknown };
        if (m.t === "chosen") {
          if (m.yes)
            void uploadFiles(socket).catch((err) =>
              setStatus({
                phase: "error",
                why: `The remote page couldn't be given to the companion: ${(err as Error).message}`,
              }),
            );
          else setStatus({ phase: "elsewhere" });
        } else if (m.t === "lan") {
          lanUrls.current = m.error ? [] : (m.urls as string[]);
          if (typeof m.computer === "string") setCompanionName(m.computer);
          setStatus(
            m.error
              ? { phase: "error", why: String(m.error) }
              : {
                  phase: "ready",
                  urls: m.urls as string[],
                  local: (m.local as string | undefined) ?? undefined,
                },
          );
        } else relayed("lan", m);
      };
      socket.onclose = () => {
        if (sockets.current.lan === socket) sockets.current.lan = null;
        forget("lan");
        if (!stopped) retry = setTimeout(connect, 3000);
      };
    };
    void connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      sockets.current.lan?.close();
      sockets.current.lan = null;
    };
  }, [on, presenting]); // eslint-disable-line react-hooks/exhaustive-deps

  // online too, signed in: the account's server relays a remote that can't reach this computer (phase 3)
  const signedInTo = account()?.server;
  useEffect(() => {
    const a = account();
    if (!on || !presenting) return void setOnline({ phase: "off" });
    if (!a) return void setOnline({ phase: "signed-out" });
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let wait = 2000;
    const connect = () => {
      setOnline({ phase: "connecting" });
      const url = new URL("api/remote/host", a.server);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      url.search = new URLSearchParams({
        token: a.token,
        session: session.current,
        name: computerRef.current,
      }).toString();
      const socket = new WebSocket(url);
      socket.binaryType = "arraybuffer";
      sockets.current.online = socket;
      socket.onopen = () => {
        wait = 2000;
        setOnline({
          phase: "ready",
          url: `${new URL("remote", a.server).href}#session=${session.current}`,
        });
      };
      socket.onmessage = (e: MessageEvent<string | ArrayBuffer>) =>
        typeof e.data === "string" && relayed("online", JSON.parse(e.data));
      socket.onclose = () => {
        if (sockets.current.online === socket) sockets.current.online = null;
        forget("online");
        if (stopped) return;
        setOnline({ phase: "connecting" });
        // no internet, or the server away: tried again, less often the longer it lasts
        retry = setTimeout(connect, wait);
        wait = Math.min(wait * 2, 60_000);
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      sockets.current.online?.close();
      sockets.current.online = null;
    };
  }, [on, presenting, signedInTo]); // eslint-disable-line react-hooks/exhaustive-deps

  // the output window opened or closed: the companion prefers the page that has it
  const output = Boolean(op.openWindows.output);
  useEffect(() => {
    if (sockets.current.lan?.readyState === WebSocket.OPEN)
      sockets.current.lan.send(JSON.stringify(hostInfo()));
  }, [output]); // eslint-disable-line react-hooks/exhaustive-deps

  // a device removed (here or on another computer): shut out now
  useEffect(() => {
    const ids = new Set(devices.map((d) => d.id));
    for (const r of remotes.current.values())
      if (r.welcomed && r.device && !ids.has(r.device)) {
        send(r, { t: "denied", why: "This device was removed from the remote.", code: true });
        drop(r);
      }
  }, [devices]); // eslint-disable-line react-hooks/exhaustive-deps

  const turn = (next: boolean) => {
    saveDevice({ ...device(), remoteOn: next || undefined });
    setOn(next);
    if (next) setCode(newCode());
  };
  const removeDevice = (id: string) => {
    putDoc("remoteDevices", id, null);
    setDevices(pairedDevices());
  };
  /** Where a device pairs: the remote's addresses, with the pairing code after # (never sent over the network as an address). */
  // (the QR code has the first: an address, which every device resolves; presenter.local is listed for typing)
  const pairUrls =
    status.phase === "ready"
      ? [...status.urls, ...(status.local ? [status.local] : [])].map((u) => `${u}#pair=${code}`)
      : [];
  // the name known later (the companion said it) or changed: the account's server lists this computer by it
  useEffect(() => {
    const s = sockets.current.online;
    if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify({ t: "name", name: computer }));
  }, [computer, online.phase]);

  /** The second way in, online, for a device that can't reach this computer. */
  const onlinePairUrl = online.phase === "ready" ? `${online.url}&pair=${code}` : undefined;

  /** The addresses to type on a device (then the code), presenter.local first where it answers. */
  const typeUrls =
    status.phase === "ready" ? [...(status.local ? [status.local] : []), ...status.urls] : [];

  return {
    on,
    turn,
    status,
    online,
    connected,
    code,
    codeChanges,
    codeLasts: PAIR_MS / 2,
    pairUrls,
    typeUrls,
    onlinePairUrl,
    devices,
    removeDevice,
    computer,
    renameComputer,
  };
}

export type RemoteHost = ReturnType<typeof useRemoteHost>;
