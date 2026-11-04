// The remote's connection (docs/remote.md): to the operator page presenting,
// through a relay. Two ways:
// - the local network: Presenter Companion on that computer served this page
//   (http://192.168.x.x:7700/), and relays (apps/companion/remote.js);
// - online: the account's server (https://…/presenter/remote#session=…),
//   for a device that can't reach that computer (apps/server/src/remote-relay.ts).
// A page from the companion falls back online when the local network drops,
// and back again when it returns (a page from the website can't reach the
// local network at all: browsers don't let it). It says who it is (its device
// token, or the pairing code from the QR code, after # in its address; online,
// a sign-in to the account on this browser too), keeps the token it's given,
// and connects again whenever the connection drops.
import {
  PROTOCOL,
  type FromRemote,
  type RemoteAsk,
  type RemoteCommand,
  type RemoteState,
  type ToRemote,
} from "@ewport/protocol";

const TOKEN = "presenter.remoteDevice";
/** The online way to the computer presenting, as the local page was last told it. */
const ONLINE = "presenter.remoteOnline";
const read = (key: string) => {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
/** This browser's sign-in to the account, if the website signed in here (online only: the same site). */
const signIn = () => {
  try {
    return (JSON.parse(read("presenter.account") ?? "null") as { token?: string } | null)?.token;
  } catch {
    return undefined;
  }
};

/** "iPhone", "Android tablet", "Mac": what a device is called until renamed. */
export function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Android phone" : "Android tablet";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows computer";
  return "A device";
}

const fragment = () => new URLSearchParams(location.hash.slice(1));
const stored = () => read(TOKEN);

export type Connection =
  | { phase: "connecting" }
  | {
      phase: "in";
      device: { id: string; name: string };
      via: "lan" | "online";
      lan?: string[];
      computer?: string;
    }
  | { phase: "out"; why: string; reload?: boolean }
  | { phase: "lost" }
  /** Online, the computer presenting isn't connected (yet). */
  | { phase: "waiting" }
  /** Not paired: the code shown on the presenting computer, typed here, pairs it (`why`: what went wrong, if a code was tried). */
  | { phase: "code"; why?: string };

export class RemoteClient {
  private ws: WebSocket | null = null;
  private next = 0;
  private waiting = new Map<number, (m: Extract<ToRemote, { t: "done" | "answer" }>) => void>();
  /** An answer whose file comes as the next binary message. */
  private fileFor?: { id: number; type: string };
  private files = new Map<string, Promise<string | undefined>>();
  private stopped = false;
  /** Online (the page's address says which computer: #session=…), not through the companion that served it. */
  readonly onlinePage = Boolean(fragment().get("session"));
  /** Which way it's connected now; and, a local page, how many times in a row the local network failed. */
  private via: "lan" | "online" = this.onlinePage ? "online" : "lan";
  private lanFailures = 0;
  private probe?: ReturnType<typeof setInterval>;
  onState: (s: RemoteState) => void = () => {};
  onConnection: (c: Connection) => void = () => {};

  start() {
    this.stopped = false;
    this.connect();
  }

  /** The online relay's address for this computer, if known (the page's own, or as the local page was told). */
  private onlineUrl(): string | undefined {
    const f = fragment();
    const known = this.onlinePage
      ? { server: new URL("./", location.href).href, session: f.get("session")! }
      : (JSON.parse(read(ONLINE) ?? "null") as { server: string; session: string } | null);
    if (!known) return undefined;
    const url = new URL("api/remote/ws", known.server);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams({ session: known.session });
    // signed in to the account on this browser (the website's own page): let in without pairing
    const token = this.onlinePage ? signIn() : undefined;
    if (token) params.set("token", token);
    url.search = params.toString();
    return url.href;
  }

  private connect() {
    this.onConnection({ phase: "connecting" });
    const online = this.via === "online" ? this.onlineUrl() : undefined;
    const ws = new WebSocket(
      online ?? `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`,
    );
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      if (this.via === "lan") this.lanFailures = 0;
      this.hello();
    };
    ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
      if (typeof e.data !== "string") {
        const f = this.fileFor;
        this.fileFor = undefined;
        if (f)
          this.waiting.get(f.id)?.({
            t: "answer",
            id: f.id,
            ok: true,
            data: URL.createObjectURL(new Blob([e.data], { type: f.type })),
          });
        return;
      }
      const m = JSON.parse(e.data) as ToRemote;
      if (m.t === "again") return this.hello();
      if (m.t === "offline") return this.onConnection({ phase: "waiting" });
      if (m.t === "welcome") {
        // let in: from now on by its own token
        this.typed = undefined;
        this.wasIn = true;
        const token = m.device.token ?? fragment().get("device") ?? stored();
        if (m.device.token) write(TOKEN, m.device.token);
        // the way online, kept by the local page for when the local network drops
        if (m.via.online && !this.onlinePage) write(ONLINE, JSON.stringify(m.via.online));
        // its address now says who it is, to bookmark (a new address of this computer is another page to the browser)
        const session = this.onlinePage ? fragment().get("session") : undefined;
        const keep = new URLSearchParams({
          ...(session ? { session } : {}),
          ...(token && m.device.id !== "account" ? { device: token } : {}),
        }).toString();
        history.replaceState(null, "", keep ? `#${keep}` : location.pathname);
        return this.onConnection({
          phase: "in",
          device: { id: m.device.id, name: m.device.name },
          via: this.via,
          lan: m.via.lan,
          computer: m.computer,
        });
      }
      if (m.t === "denied") {
        this.stopped = true;
        // not paired, or a code that didn't do: the code typed here
        // (why, once a code was tried, or this device had been in: removed, say; a new one is just asked)
        if (m.code)
          return this.onConnection({
            phase: "code",
            why: this.typed || this.wasIn ? m.why : undefined,
          });
        return this.onConnection({ phase: "out", why: m.why, reload: m.reload });
      }
      if (m.t === "state") return this.onState(m);
      if (m.t === "answer" && m.ok && m.size !== undefined) {
        this.fileFor = { id: m.id, type: m.type ?? "application/octet-stream" };
        return;
      }
      if (m.t === "done" || m.t === "answer") this.waiting.get(m.id)?.(m);
    };
    ws.onclose = () => {
      for (const [id, resolve] of this.waiting)
        resolve({ t: "done", id, ok: false, why: "Not connected." });
      this.waiting.clear();
      if (this.stopped || this.ws !== ws) return;
      this.onConnection({ phase: "lost" });
      // the local network gone (twice in a row): online, if it knows the way, and back when the local network returns
      if (this.via === "lan" && !opened) this.lanFailures++;
      if (
        this.via === "lan" &&
        (this.lanFailures >= 2 || (opened && this.lanFailures >= 1)) &&
        this.onlineUrl()
      ) {
        this.via = "online";
        this.watchLan();
      }
      setTimeout(() => this.connect(), this.via === "online" && opened ? 2000 : 1500);
    };
  }

  /** Online for now, a local page: the local network looked at every few seconds, and gone back to once it answers. */
  private watchLan() {
    if (this.onlinePage || this.probe) return;
    this.probe = setInterval(async () => {
      const back = await fetch("/remote.html", { cache: "no-store" }).then(
        (r) => r.ok,
        () => false,
      );
      if (!back || this.via === "lan") return;
      clearInterval(this.probe);
      this.probe = undefined;
      this.via = "lan";
      this.lanFailures = 0;
      const old = this.ws;
      this.ws = null;
      old?.close();
      this.connect();
    }, 5000);
  }

  /** Which way it's connected (for the page to say). */
  get route() {
    return this.via;
  }

  private hello() {
    const f = fragment();
    // a code typed: it pairs this device afresh (a token kept from before didn't do)
    const device = this.typed ? undefined : (f.get("device") ?? stored());
    const pair = this.typed ?? f.get("pair") ?? undefined;
    this.send({ t: "hello", v: PROTOCOL, device, pair, name: deviceName() });
  }

  /** The code typed on this device (as the presenting computer shows it): tried, connecting again. */
  private typed?: string;
  /** It had been let in, this time the page was open. */
  private wasIn = false;
  pairWith(code: string) {
    this.typed = code.replace(/\D/g, "");
    this.stopped = false;
    const old = this.ws;
    this.ws = null;
    old?.close();
    this.connect();
  }

  private send(m: FromRemote) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** A command; resolves with why it wasn't carried out, if it wasn't. */
  command(c: RemoteCommand): Promise<string | undefined> {
    const id = ++this.next;
    return new Promise((resolve) => {
      this.waiting.set(id, (m) => {
        this.waiting.delete(id);
        resolve(m.ok ? undefined : (m.why ?? "Not done."));
      });
      this.send({ t: "cmd", id, ...c } as FromRemote);
    });
  }

  ask<T>(a: RemoteAsk): Promise<T> {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, (m) => {
        this.waiting.delete(id);
        if (m.ok) resolve((m as { data?: unknown }).data as T);
        else reject(new Error(m.why ?? "Not answered."));
      });
      this.send({ t: "get", id, ...a } as FromRemote);
    });
  }

  /** A picture or video of the library, as an address this page can show (asked for once). */
  file(path: string): Promise<string | undefined> {
    let url = this.files.get(path);
    if (!url) {
      url = this.ask<string>({ what: "file", path }).catch(() => {
        this.files.delete(path);
        return undefined;
      });
      this.files.set(path, url);
    }
    return url;
  }
}
