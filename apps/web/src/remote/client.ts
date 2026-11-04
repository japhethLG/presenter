// The remote's connection (docs/remote.md): to Presenter Companion on the
// presenting computer, which served this page and relays to the operator page
// there (apps/companion/remote.js). It says who it is (its device token, or the
// pairing code from the QR code, both after # in its address), keeps the token
// it's given, and connects again whenever the connection drops.
import { PROTOCOL, type FromRemote, type RemoteAsk, type RemoteCommand, type RemoteState, type ToRemote } from "./protocol.ts";

const TOKEN = "presenter.remoteDevice";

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
const stored = () => {
  try {
    return localStorage.getItem(TOKEN) ?? undefined;
  } catch {
    return undefined;
  }
};

export type Connection = { phase: "connecting" } | { phase: "in"; device: { id: string; name: string } } | { phase: "out"; why: string; reload?: boolean } | { phase: "lost" };

export class RemoteClient {
  private ws: WebSocket | null = null;
  private next = 0;
  private waiting = new Map<number, (m: Extract<ToRemote, { t: "done" | "answer" }>) => void>();
  /** An answer whose file comes as the next binary message. */
  private fileFor?: { id: number; type: string };
  private files = new Map<string, Promise<string | undefined>>();
  private stopped = false;
  onState: (s: RemoteState) => void = () => {};
  onConnection: (c: Connection) => void = () => {};

  start() {
    this.stopped = false;
    this.connect();
  }

  private connect() {
    this.onConnection({ phase: "connecting" });
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => this.hello();
    ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
      if (typeof e.data !== "string") {
        const f = this.fileFor;
        this.fileFor = undefined;
        if (f) this.waiting.get(f.id)?.({ t: "answer", id: f.id, ok: true, data: URL.createObjectURL(new Blob([e.data], { type: f.type })) });
        return;
      }
      const m = JSON.parse(e.data) as ToRemote;
      if (m.t === "again") return this.hello();
      if (m.t === "welcome") {
        if (m.device.token) {
          try {
            localStorage.setItem(TOKEN, m.device.token);
          } catch {}
          // its address now says who it is, to bookmark (a new address of this computer is another page to the browser)
          history.replaceState(null, "", `#device=${m.device.token}`);
        }
        return this.onConnection({ phase: "in", device: { id: m.device.id, name: m.device.name } });
      }
      if (m.t === "denied") {
        this.stopped = true;
        return this.onConnection({ phase: "out", why: m.why, reload: m.reload });
      }
      if (m.t === "state") return this.onState(m);
      if (m.t === "answer" && m.ok && m.size !== undefined) return void (this.fileFor = { id: m.id, type: m.type ?? "application/octet-stream" });
      if (m.t === "done" || m.t === "answer") this.waiting.get(m.id)?.(m);
    };
    ws.onclose = () => {
      for (const [id, resolve] of this.waiting) resolve({ t: "done", id, ok: false, why: "Not connected." });
      this.waiting.clear();
      if (this.stopped) return;
      this.onConnection({ phase: "lost" });
      setTimeout(() => this.connect(), 2000);
    };
  }

  private hello() {
    const f = fragment();
    const device = f.get("device") ?? stored();
    const pair = f.get("pair") ?? undefined;
    this.send({ t: "hello", v: PROTOCOL, device, pair, name: deviceName() });
  }

  private send(m: FromRemote) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** A command; resolves with why it wasn't carried out, if it wasn't. */
  command(c: RemoteCommand): Promise<string | undefined> {
    const id = ++this.next;
    return new Promise((resolve) => {
      this.waiting.set(id, (m) => (this.waiting.delete(id), resolve(m.ok ? undefined : (m.why ?? "Not done."))));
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
