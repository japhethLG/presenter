// The remote's host (docs/remote.md): the operator page presenting, through
// Presenter Companion on this computer, which relays phones, tablets and
// laptops on the local network to it (apps/companion/remote.js). This page
// decides who may connect, tells each remote what's on Live and Preview and
// in the schedule, answers what it asks (the library, a search, a picture),
// and carries out its commands as its own buttons would.
//
// Who may: a device paired by the QR code (a pairing code in it, good for ten
// minutes), which is then given a token of its own to keep. The tokens are
// kept in the account's settings as hashes (remoteDevices), so every computer
// of the account knows the same devices, and each can be removed.
import { embedOf, type EwBible, formatRef, LIVE_TAB_TITLES, liveTabs, parsePassage, passageRef, type ScheduleItem, searchText, type Song, VerseSearch } from "@ewport/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { companionBase, companionStatus } from "../companion.ts";
import { mediaUrl } from "../platform.ts";
import { isDesktop } from "../sync.ts";
import { PROTOCOL, type FromRemote, type RemoteCommand, type RemoteItem, type RemoteLibrary, type RemoteSlides, type RemoteState, type ToRemote } from "../remote/protocol.ts";
import { device, saveDevice } from "../store.ts";
import type { Operator } from "./useOperator.ts";

/** How long a pairing code shown in the QR code lets a device in. */
const PAIR_MS = 10 * 60_000;

export type RemoteHostStatus =
  | { phase: "off" }
  | { phase: "starting" }
  /** No Presenter Companion here, or one from before the remote. */
  | { phase: "no-companion" }
  | { phase: "old-companion" }
  /** Another operator page on this computer (the desktop app, another browser) is the one the companion relays to. */
  | { phase: "elsewhere" }
  | { phase: "ready"; urls: string[] }
  | { phase: "error"; why: string };

export interface ConnectedRemote {
  conn: number;
  name: string;
  address: string;
  device?: string;
}

const randomText = (bytes: number) =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const sha256 = async (text: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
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
  if (!s) searches.set(bible, (s = new VerseSearch(bible.books.flatMap((b) => bible.bookVerses(b.number)))));
  return s;
};

interface Remote extends ConnectedRemote {
  welcomed: boolean;
  /** The slides last sent it, by panel: sent again only when changed. */
  sent: { live?: string; preview?: string };
}

export function useRemoteHost(op: Operator) {
  const [on, setOn] = useState(() => Boolean(device().remoteOn) && !op.planner);
  const [status, setStatus] = useState<RemoteHostStatus>({ phase: on ? "starting" : "off" });
  const [connected, setConnected] = useState<ConnectedRemote[]>([]);
  const [code, setCode] = useState(() => randomText(9));
  const codes = useRef<{ code: string; until: number }[]>([]);
  const ws = useRef<WebSocket | null>(null);
  const remotes = useRef(new Map<number, Remote>());
  const opRef = useRef(op);
  opRef.current = op;

  // a fresh pairing code every ten minutes; the one before still good for its ten
  useEffect(() => {
    if (!on) return;
    codes.current = [...codes.current.filter((c) => c.until > Date.now()), { code, until: Date.now() + PAIR_MS }];
    const t = setTimeout(() => setCode(randomText(9)), PAIR_MS / 2);
    return () => clearTimeout(t);
  }, [on, code]);

  const send = (conn: number, msg: ToRemote) => ws.current?.readyState === WebSocket.OPEN && ws.current.send(JSON.stringify({ t: "to", conn, msg }));
  const sendFile = (conn: number, msg: ToRemote, bytes: ArrayBuffer) => {
    if (ws.current?.readyState !== WebSocket.OPEN) return;
    send(conn, msg);
    ws.current.send(JSON.stringify({ t: "bin", conn }));
    ws.current.send(bytes);
  };
  const listConnected = () => setConnected([...remotes.current.values()].filter((r) => r.welcomed).map(({ conn, name, address, device }) => ({ conn, name, address, device })));

  // ---- what's shown, for the remotes

  /** The state as each remote is told it: slides only to those that haven't them yet. */
  const state = useCallback((): { full: RemoteState; light: string } => {
    const op = opRef.current;
    const live = op.live;
    const preview = op.preview;
    const liveSlides: RemoteSlides | undefined = live ? { key: keyOf(live.item.id, op.liveSlides, op.liveState.theme), slides: op.liveSlides, theme: op.liveState.theme } : undefined;
    const previewTheme = preview ? op.themeOf(preview.item) : null;
    const previewSlides: RemoteSlides | undefined = preview
      ? { key: keyOf(preview.item.id, preview.item.title, op.previewSlides, previewTheme), slides: op.previewSlides, theme: previewTheme }
      : undefined;
    const media = op.liveMedia
      ? {
          kind: op.liveMedia.kind,
          controllable: op.liveMedia.kind === "video" || Boolean(embedOf(op.liveMedia.key)?.control),
          playing: op.mediaPlaying,
          muted: op.mediaReport?.muted ?? op.mediaMuted,
          ...(op.mediaReport ? { at: op.mediaReport.at, duration: op.mediaReport.duration, when: op.mediaReport.when } : {}),
        }
      : undefined;
    const full: RemoteState = {
      t: "state",
      schedule: { title: op.schedule.title, items: op.schedule.items.map((x) => ({ id: x.id, title: x.title, type: x.type })) },
      live: live && liveSlides ? { itemId: live.item.id, title: live.item.title, index: live.index, tab: op.tabs.active ?? undefined, slides: liveSlides } : null,
      tabs: liveTabs(op.grouping).map((tab) => ({ tab, title: LIVE_TAB_TITLES[tab], item: op.tabs.shown[tab]?.item.title, active: op.tabs.active === tab })),
      back: op.backTo?.item.title,
      mode: op.mode,
      logo: op.settings.logo,
      preview:
        preview && previewSlides
          ? { itemId: preview.item.id, title: preview.item.title, index: preview.index, inSchedule: op.schedule.items.some((x) => x.id === preview.item.id), slides: previewSlides }
          : null,
      media,
      output: Boolean(op.openWindows.output),
    };
    const light = JSON.stringify({ ...full, live: full.live && { ...full.live, slides: full.live.slides.key }, preview: full.preview && { ...full.preview, slides: full.preview.slides.key } });
    return { full, light };
  }, []);

  /** The state to one remote: the panels' slides left out where it has them already. */
  const tell = useCallback((r: Remote, full: RemoteState) => {
    const strip = (s: RemoteSlides, was: string | undefined): RemoteSlides => (s.key === was ? { key: s.key } : s);
    const msg: RemoteState = {
      ...full,
      live: full.live && { ...full.live, slides: strip(full.live.slides, r.sent.live) },
      preview: full.preview && { ...full.preview, slides: strip(full.preview.slides, r.sent.preview) },
    };
    r.sent = { live: full.live?.slides.key, preview: full.preview?.slides.key };
    send(r.conn, msg);
  }, []);

  const lastLight = useRef("");
  useEffect(() => {
    if (status.phase !== "ready" || !remotes.current.size) return;
    const { full, light } = state();
    if (light === lastLight.current) return;
    lastLight.current = light;
    for (const r of remotes.current.values()) if (r.welcomed) tell(r, full);
  });

  // ---- what they ask, and what they do

  async function hello(r: Remote, m: Extract<FromRemote, { t: "hello" }>) {
    const op = opRef.current;
    if (m.v !== PROTOCOL) return send(r.conn, { t: "denied", why: "This remote is another version than Presenter: reload it.", reload: true });
    r.name = String(m.name || "A device").slice(0, 60);
    const devices = op.settings.remoteDevices ?? [];
    if (m.device) {
      const hash = await sha256(m.device);
      const known = devices.find((d) => d.hash === hash);
      if (known) {
        r.device = known.id;
        r.name = known.name;
        // when it was last seen, once a day at most (each change syncs)
        if (!known.seen || Date.now() - known.seen > 86_400_000) op.saveSettings({ ...op.settings, remoteDevices: devices.map((d) => (d.id === known.id ? { ...d, seen: Date.now() } : d)) });
        return welcome(r);
      }
    }
    if (m.pair && codes.current.some((c) => c.code === m.pair && c.until > Date.now())) {
      const token = randomText(24);
      const id = crypto.randomUUID();
      r.device = id;
      op.saveSettings({ ...op.settings, remoteDevices: [...devices, { id, name: r.name, hash: await sha256(token), paired: Date.now(), seen: Date.now() }] });
      return welcome(r, token);
    }
    send(r.conn, { t: "denied", why: m.pair ? "That code has run out: scan the code on the presenting computer again." : "This device isn't paired: scan the code on the presenting computer." });
    ws.current?.send(JSON.stringify({ t: "drop", conn: r.conn }));
  }

  function welcome(r: Remote, token?: string) {
    r.welcomed = true;
    r.sent = {};
    send(r.conn, { t: "welcome", v: PROTOCOL, device: { id: r.device!, name: r.name, ...(token ? { token } : {}) } });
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
      return { id: "library", type: "scripture" as const, bibleId: bible.abbrev, passage: ref, title: `${ref} (${bible.abbrev})` };
    }
    if ("media" in item) return op.media.includes(item.media) ? { id: "library", type: "media" as const, path: item.media, title: item.media.split("/").pop() ?? item.media } : undefined;
    const p = op.presentations.find((x) => x.id === item.presentation);
    return p && { id: "library", type: "presentation" as const, presentationId: p.id, title: p.title };
  }

  /** A command, as the operator's own buttons would carry it out; refused if what it was based on has changed. */
  function command(c: RemoteCommand): string | undefined {
    const op = opRef.current;
    const live = op.live;
    switch (c.cmd) {
      case "next":
      case "prev":
        if (!live) return "Nothing is live.";
        if (c.at && (c.at.itemId !== live.item.id || c.at.index !== live.index)) return "Live had moved on: shown as it is now.";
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
      case "preview-slide":
        if (!op.preview || op.preview.item.id !== c.itemId) return "Preview had changed: shown as it is now.";
        op.setPreview({ ...op.preview, index: c.index });
        return;
      case "go-live":
        if (!op.preview || op.preview.item.id !== c.itemId) return "Preview had changed: shown as it is now.";
        op.goLive(op.preview.item, Math.max(0, Math.min(c.index, op.previewSlides.length - 1)));
        return;
      case "media":
        if (!op.liveMedia) return "No video is live.";
        if (c.action === "play" || c.action === "pause") op.setMediaPlaying(c.action === "play");
        else if (c.action === "start") op.seekMedia(0), op.setMediaPlaying(true);
        else if (c.action === "seek") op.seekMedia(c.to);
        else if (c.action === "mute") op.setMediaMuted(true);
        else op.askSound();
        return;
    }
  }

  async function answer(r: Remote, m: Extract<FromRemote, { t: "get" }>) {
    const op = opRef.current;
    const reply = (data: unknown) => send(r.conn, { t: "answer", id: m.id, ok: true, data });
    if (m.what === "library") {
      const library: RemoteLibrary = {
        songs: [...op.songs].sort((a, b) => a.title.localeCompare(b.title)).map((s) => ({ id: s.id, title: s.title, author: s.author || undefined })),
        bibles: [...op.bibles.values()].map((b) => ({ id: b.abbrev, name: b.name })),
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
      if (!bible) return send(r.conn, { t: "answer", id: m.id, ok: false, why: "That Bible isn't in the library." });
      const p = parsePassage(m.text, bible.books);
      if (p) return reply({ passage: passageRef(p, bible.books) });
      if (!/\p{L}{3}/u.test(m.text)) return reply({ found: [], total: 0 });
      const { found, total } = searchOf(bible).find(m.text, 30);
      return reply({ found: found.map(({ verse: v }) => ({ ref: formatRef(v, bible.books), text: v.text })), total });
    }
    if (m.what === "file") {
      const url = await mediaUrl(m.path);
      if (!url) return send(r.conn, { t: "answer", id: m.id, ok: false, why: "Not in the library." });
      const blob = await (await fetch(url)).blob();
      return sendFile(r.conn, { t: "answer", id: m.id, ok: true, type: blob.type, size: blob.size }, await blob.arrayBuffer());
    }
  }

  function fromRemote(conn: number, m: FromRemote) {
    const r = remotes.current.get(conn);
    if (!r || !m || typeof m !== "object") return;
    if (m.t === "hello") return void hello(r, m);
    if (!r.welcomed) return;
    if (m.t === "cmd") {
      const why = command(m);
      send(conn, { t: "done", id: m.id, ok: !why, why });
      // refused: the remote is shown where things are now
      if (why) tell(r, state().full);
    } else if (m.t === "get") void answer(r, m).catch((e) => send(conn, { t: "answer", id: m.id, ok: false, why: String((e as Error).message ?? e) }));
  }

  // ---- the companion

  /** The remote page's files, for the companion to serve: this build's (remote-files.json), fetched from where this page came from. */
  async function uploadFiles(socket: WebSocket) {
    const list = (await (await fetch("./remote-files.json")).json()) as { version: string; files: { path: string; type: string }[] };
    const bodies = await Promise.all(list.files.map(async (f) => (await fetch(`.${f.path}`)).arrayBuffer()));
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ t: "files", version: list.version, files: list.files }));
    for (const b of bodies) socket.send(b);
  }

  const hostInfo = (claim = false) => ({ t: "host", on: true, output: Boolean(opRef.current.openWindows.output), name: isDesktop ? "The desktop app" : "A browser", claim });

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
      if (!s) return (setStatus({ phase: "no-companion" }), void (retry = setTimeout(connect, 5000)));
      if (!s.remote?.lan) return setStatus({ phase: "old-companion" });
      const socket = new WebSocket(`${(await companionBase()).replace(/^http/, "ws")}/remote-host`);
      socket.binaryType = "arraybuffer";
      ws.current = socket;
      socket.onopen = () => socket.send(JSON.stringify(hostInfo(true)));
      socket.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
        if (typeof e.data !== "string") return;
        const m = JSON.parse(e.data) as { t: string; [k: string]: unknown };
        if (m.t === "chosen") {
          if (m.yes) void uploadFiles(socket).catch((err) => setStatus({ phase: "error", why: `The remote page couldn't be given to the companion: ${(err as Error).message}` }));
          else setStatus({ phase: "elsewhere" });
        } else if (m.t === "lan") setStatus(m.error ? { phase: "error", why: String(m.error) } : { phase: "ready", urls: m.urls as string[] });
        else if (m.t === "open") remotes.current.set(m.conn as number, { conn: m.conn as number, address: String(m.address ?? ""), name: "", welcomed: false, sent: {} });
        else if (m.t === "gone") remotes.current.delete(m.conn as number), listConnected();
        else if (m.t === "from") fromRemote(m.conn as number, m.msg as FromRemote);
      };
      socket.onclose = () => {
        if (ws.current === socket) ws.current = null;
        remotes.current.clear();
        listConnected();
        if (!stopped) retry = setTimeout(connect, 3000);
      };
    };
    void connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      ws.current?.close();
      ws.current = null;
    };
  }, [on, presenting]); // eslint-disable-line react-hooks/exhaustive-deps

  // the output window opened or closed: the companion prefers the page that has it
  const output = Boolean(op.openWindows.output);
  useEffect(() => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(hostInfo()));
  }, [output]); // eslint-disable-line react-hooks/exhaustive-deps

  // a device removed (here or on another computer): shut out now
  const devices = op.settings.remoteDevices;
  useEffect(() => {
    const ids = new Set((devices ?? []).map((d) => d.id));
    for (const r of remotes.current.values())
      if (r.welcomed && r.device && !ids.has(r.device)) {
        send(r.conn, { t: "denied", why: "This device was removed from the remote." });
        ws.current?.send(JSON.stringify({ t: "drop", conn: r.conn }));
      }
  }, [devices]); // eslint-disable-line react-hooks/exhaustive-deps

  const turn = (next: boolean) => {
    saveDevice({ ...device(), remoteOn: next || undefined });
    setOn(next);
    if (next) setCode(randomText(9));
  };
  const removeDevice = (id: string) => {
    const op = opRef.current;
    op.saveSettings({ ...op.settings, remoteDevices: (op.settings.remoteDevices ?? []).filter((d) => d.id !== id) });
  };
  /** Where a device pairs: the remote's addresses, with the pairing code after # (never sent over the network as an address). */
  const pairUrls = status.phase === "ready" ? status.urls.map((u) => `${u}#pair=${code}`) : [];

  return { on, turn, status, connected, pairUrls, devices: devices ?? [], removeDevice };
}

export type RemoteHost = ReturnType<typeof useRemoteHost>;
