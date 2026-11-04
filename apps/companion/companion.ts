// The companion's server: what the website (and the desktop app) asks of this
// computer through Presenter Companion, which keeps running for it in the
// background (main.ts). A web page can't reach PowerPoint or Word; this can.
//
// It listens on 127.0.0.1 only, and answers only the app's own pages: the
// website, the desktop app (app://presenter), and those named in
// PRESENTER_COMPANION_ORIGINS (the tests). Anything else on this computer that
// a browser shows gets nothing: a page's Origin is the browser's to set. Chrome
// asks the user once before a website may reach it ("local network access").
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync } from "node:fs";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import type { createListening } from "./listen.ts";
import type { createRemoteRelay } from "./remote.ts";

/** Where the web version looks for it (apps/web/src/shared/platform/companion.ts). */
export const COMPANION_PORT = 47320;
const SITE = "https://bigclawdprojects.crabdance.com";

/** Whether an Office app is installed: on a Mac, in Applications; on Windows, registered. */
async function installed(app: string): Promise<boolean> {
  if (process.platform === "darwin") return existsSync(`/Applications/Microsoft ${app}.app`);
  if (process.platform !== "win32") return false;
  return new Promise((resolve) =>
    execFile("reg", ["query", `HKCR\\${app}.Application\\CurVer`], { windowsHide: true }, (error) =>
      resolve(!error),
    ),
  );
}

// ---- what it drives: each made where it can be (main.ts), else left out

/** Where a slideshow is: its slide (1, the presentation's first shown), whether it has ended; on Windows its clicks too. */
export interface ShowState {
  slide: number;
  done: boolean;
  click?: number;
  clicks?: number;
}

/** PowerPoint, for slideshows: powerpoint.ts on a Mac, windows.ts on Windows. Presentations by id. */
export interface PowerPointDriver {
  /** It goes to a slide during a show (Windows); a Mac starts its show again there. */
  seeks?: boolean;
  available(): Promise<boolean>;
  open(bytes: Buffer, name: string): Promise<string>;
  pdf(id: string): Promise<Buffer>;
  /** Its slideshow from slide `start`: the title of its window, to capture it by. */
  show(id: string, start?: number): Promise<string>;
  step(id: string, action: string): Promise<ShowState>;
  goTo?(id: string, slide: number): Promise<ShowState>;
  state(id: string): Promise<ShowState>;
  stop(id: string): Promise<void>;
  close(id: string): Promise<void>;
}

/** Watching a window's pictures: stopped by this. */
export interface Watching {
  stop(): Promise<void>;
}

/** The slideshow window's pictures (capture.ts). */
export interface Capture {
  allowed?(): Promise<boolean>;
  ask?(): Promise<void>;
  watch(title: string, onFrame: (jpeg: Buffer) => void): Promise<Watching>;
}

/** The kinds of file Office edits here. */
export interface OfficeKinds {
  pptx?: boolean;
  docx?: boolean;
}

/** A file being edited in its app (editing.ts edit). */
export interface EditSession {
  stop(): void;
  done(): Promise<void>;
}

export interface EditOptions {
  pdf?: boolean;
  onSaved(file: Buffer, pdf: Buffer | undefined): void;
  onClosed(): void;
}

/** Files edited in PowerPoint and Word (editing.ts). */
export interface Editing {
  convert(bytes: Buffer, name: string): Promise<Buffer>;
  kinds(): OfficeKinds;
  edit(bytes: Buffer, name: string, options: EditOptions): Promise<EditSession>;
}

export type Listening = ReturnType<typeof createListening>;
export type RemoteRelay = ReturnType<typeof createRemoteRelay>;

/** A page's command (its JSON): `cmd`, its `id`, and what that command names. */
interface Command {
  id: unknown;
  cmd: string;
  doc: string;
  name: string;
  from?: number;
  action: string;
  pdf?: boolean;
  model: string;
  base?: string;
  seconds: number;
}

// ---- a WebSocket, by hand (Node has no server of its own, and the app carries no packages)

/** A WebSocket connection (webSocket): its messages out. */
export interface Conn {
  text(s: string): void;
  binary(b: Buffer): void;
  /** A picture: sent, or kept as the one to send once the connection has caught up (any before it dropped). */
  picture(b: Buffer): void;
  close(): void;
}

/** A connection's frames as messages: text (a string) or binary (a Buffer); pings answered. */
export function webSocket(
  socket: Duplex,
  onMessage: (data: string | Buffer) => void,
  onClose: () => void,
): Conn {
  let buffer = Buffer.alloc(0);
  let parts: Buffer[] = [];
  let partsText = false;
  const frame = (opcode: number, payload: Buffer) => {
    const n = payload.length;
    const head =
      n < 126
        ? Buffer.from([0x80 | opcode, n])
        : n < 65536
          ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
          : Buffer.concat([
              Buffer.from([0x80 | opcode, 127]),
              (() => {
                const b = Buffer.alloc(8);
                b.writeBigUInt64BE(BigInt(n));
                return b;
              })(),
            ]);
    socket.write(Buffer.concat([head, payload]));
  };
  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = buffer[0]! & 0x80,
        opcode = buffer[0]! & 0x0f,
        masked = buffer[1]! & 0x80;
      let length = buffer[1]! & 0x7f,
        at = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        at = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        at = 10;
      }
      const mask = masked ? buffer.subarray(at, at + 4) : null;
      if (masked) at += 4;
      if (buffer.length < at + length) return;
      const payload = Buffer.from(buffer.subarray(at, at + length));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i]! ^= mask[i & 3]!;
      buffer = buffer.subarray(at + length);
      if (opcode === 8) return socket.end();
      if (opcode === 9) frame(10, payload);
      if (opcode === 1 || opcode === 2 || opcode === 0) {
        if (opcode !== 0) {
          parts = [];
          partsText = opcode === 1;
        }
        parts.push(payload);
        if (fin)
          onMessage(partsText ? Buffer.concat(parts).toString("utf8") : Buffer.concat(parts));
      }
    }
  });
  socket.on("close", onClose);
  socket.on("error", () => socket.destroy());
  // A slideshow's pictures come as fast as it draws (30 a second, a few MB each second): a page that falls behind
  // (a hidden tab, a computer asleep) would have them all queued here, without end, till memory ran out. Only the
  // latest matters: while the connection is behind, it waits, and is sent once it has caught up.
  let latest: Buffer | null = null;
  const BEHIND = 4 << 20;
  socket.on("drain", () => {
    if (latest && socket.writableLength < BEHIND) {
      frame(2, latest);
      latest = null;
    }
  });
  return {
    text: (s) => frame(1, Buffer.from(s, "utf8")),
    binary: (b) => frame(2, b),
    picture: (b) => {
      if (socket.writableLength < BEHIND) frame(2, b);
      else latest = b;
    },
    close: () => socket.end(),
  };
}

export interface CompanionOptions {
  version: string;
  port?: number;
  /** Other pages' origins it answers (the tests'). */
  origins?: string[];
  powerpoint?: PowerPointDriver | null;
  capture?: Capture | null;
  editing?: Editing | null;
  listening?: Listening | null;
  remote?: RemoteRelay | null;
}

export function createCompanion({
  version,
  port = COMPANION_PORT,
  origins = [],
  powerpoint: powerpointDriver = null,
  capture = null,
  editing = null,
  listening = null,
  remote = null,
}: CompanionOptions) {
  const powerpoint = powerpointDriver;
  const allowed = new Set([SITE, "app://presenter", ...origins]);
  let server: Server | null = null;
  /** The pages' connections: ended when it stops. */
  const sockets = new Set<Duplex>();

  /** What it can do here: the Office apps found. */
  async function status() {
    const [powerpoint, word] = await Promise.all([installed("PowerPoint"), installed("Word")]);
    const drives = Boolean(await powerpointDriver?.available());
    const screen = capture ? Boolean(await (capture.allowed?.() ?? true)) : false;
    return {
      app: "Presenter Companion",
      pid: process.pid,
      version,
      platform: process.platform,
      arch: process.arch,
      office: { powerpoint, word },
      pictures: drives,
      slideshows: drives && screen,
      screenRecording: capture ? screen : undefined,
      editing: editing?.kinds() ?? {},
      // listening for verses natively (0.16 and later): the models it runs here
      listening: listening?.status(),
      // the remote on the local network (0.26 and later): it relays (remote.ts)
      remote: remote ? { lan: true } : undefined,
    };
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const origin = req.headers.origin;
    if (!origin || !allowed.has(origin)) {
      res.writeHead(403, { "Content-Type": "text/plain" });
      return res.end("not for this page");
    }
    const headers = {
      "Access-Control-Allow-Origin": origin,
      Vary: "Origin",
      "Content-Type": "application/json",
    };
    if (req.method === "OPTIONS") {
      // Chrome's preflight for a public site reaching this computer
      res.writeHead(204, {
        ...headers,
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Private-Network": "true",
      });
      return res.end();
    }
    if (req.method === "GET" && req.url === "/status") {
      res.writeHead(200, headers);
      return res.end(JSON.stringify(await status()));
    }
    res.writeHead(404, headers);
    res.end(JSON.stringify({ error: "no such request" }));
  }

  /**
   * Listening for verses (listen.ts): a model loaded (its files downloaded
   * from `base` the first time, its progress told as "listen-progress" events),
   * then a piece of sound read, or the sound as it comes streamed; the sound
   * as the binary message after (16 kHz, 32-bit floats).
   */
  async function listen(m: Command, bytes: Buffer | undefined, conn: Conn): Promise<unknown> {
    if (!listening) throw new Error("this companion doesn't listen");
    const sound = () => new Float32Array(new Uint8Array(bytes!).buffer);
    switch (m.cmd) {
      case "listen-load":
        // from the page's own site, else (the desktop app's pages) this one's: the files are checked against the catalog either way
        return await listening.load(
          m.model,
          m.base ?? `${SITE}/presenter/listen/`,
          (loaded: number, total: number) =>
            conn?.text(JSON.stringify({ event: "listen-progress", model: m.model, loaded, total })),
          conn,
        );
      case "listen-read":
        return await listening.read(m.model, sound());
      case "listen-stream":
        return { heard: await listening.stream(m.model, sound()) };
      case "listen-restart":
        await listening.restart(m.model);
        return {};
      case "listen-time":
        return { took: await listening.time(m.model, m.seconds) };
      default:
        throw new Error(`no such command: ${m.cmd}`);
    }
  }

  let pages = 0;
  /**
   * A page's connection (ws://127.0.0.1:<port>/ws): its commands, as JSON with
   * an id, answered with the same id; a file goes in or out as the binary
   * message after the JSON. While it watches a slideshow, its window's pictures
   * come as binary messages of their own (a byte 1, then a JPEG).
   */
  function connect(conn: Conn) {
    let incoming: Command | null = null;
    let watching: ({ title: string } & Watching) | null = null;
    /** The presentations it opened: closed when it goes. */
    const docs = new Set<string>();
    /** The files it edits in Office, by id: no longer watched when it goes (they stay open there). */
    const edits = new Map<string, EditSession>();
    let nextEdit = 0;
    const reply = (id: unknown, result: unknown, file?: Buffer) => {
      conn.text(JSON.stringify({ id, ok: true, result, file: file ? file.length : undefined }));
      if (file) conn.binary(Buffer.concat([Buffer.from([2]), file]));
    };
    const fail = (id: unknown, e: unknown) => {
      const message = (e as Error | undefined)?.message;
      trace(`page ${page} failed: ${message ?? e}`);
      conn.text(JSON.stringify({ id, ok: false, error: String(message ?? e) }));
    };
    const page = ++pages;
    const run = async (m: Command, bytes?: Buffer) => {
      if (m.cmd?.startsWith("listen-")) return reply(m.id, await listen(m, bytes, conn));
      trace(`page ${page} ${m.cmd} ${m.doc ?? m.name ?? ""} ${m.from ?? m.action ?? ""}`);
      if (m.cmd === "allow-screen") {
        await capture?.ask?.();
        return reply(m.id, {});
      }
      if (m.cmd === "edit" || m.cmd === "done" || m.cmd === "convert") {
        if (!editing) throw new Error("Office can't be driven on this computer yet");
        if (m.cmd === "convert") return reply(m.id, {}, await editing.convert(bytes!, m.name));
        if (m.cmd === "done") {
          await edits.get(m.doc)?.done();
          edits.delete(m.doc);
          return reply(m.id, {});
        }
        const doc = `edit-${++nextEdit}`;
        const session = await editing.edit(bytes!, m.name, {
          pdf: Boolean(m.pdf),
          // a save there: its file, then its PDF, after the event
          onSaved(file, pdf) {
            conn.text(JSON.stringify({ event: "saved", doc, file: file.length, pdf: pdf?.length }));
            conn.binary(Buffer.concat([Buffer.from([3]), file]));
            if (pdf) conn.binary(Buffer.concat([Buffer.from([4]), pdf]));
          },
          onClosed() {
            edits.delete(doc);
            conn.text(JSON.stringify({ event: "closed", doc }));
          },
        });
        edits.set(doc, session);
        return reply(m.id, { doc });
      }
      if (!powerpoint) throw new Error("PowerPoint can't be driven on this computer yet");
      switch (m.cmd) {
        case "open": {
          const doc = await powerpoint.open(bytes!, m.name);
          if (docs.has(doc)) await powerpoint.close(doc);
          docs.add(doc);
          return reply(m.id, { doc });
        }
        case "pdf":
          return reply(m.id, {}, await powerpoint.pdf(m.doc));
        case "show": {
          const title = await powerpoint.show(m.doc, m.from ?? 1);
          // its window's pictures, to this page (the same window, on Windows, where a slide is gone to in the same show: watched still)
          if (watching?.title !== title) {
            await watching?.stop();
            watching = capture
              ? {
                  title,
                  ...(await capture.watch(title, (jpeg) =>
                    conn.picture(Buffer.concat([Buffer.from([1]), jpeg])),
                  )),
                }
              : null;
          }
          // `seek`: a slide can be gone to in this show (Windows), not only by starting it again there (a Mac)
          return reply(m.id, {
            ...(await powerpoint.state(m.doc)),
            seek: Boolean(powerpoint.seeks),
          });
        }
        case "step":
          return reply(m.id, await powerpoint.step(m.doc, m.action));
        case "state":
          return reply(m.id, await powerpoint.state(m.doc));
        case "stop":
          await watching?.stop();
          watching = null;
          await powerpoint.stop(m.doc);
          return reply(m.id, {});
        case "close":
          await watching?.stop();
          watching = null;
          if (docs.delete(m.doc)) await powerpoint.close(m.doc);
          return reply(m.id, {});
        default:
          throw new Error(`no such command: ${m.cmd}`);
      }
    };
    return {
      message(data: string | Buffer) {
        if (typeof data === "string") {
          let m: Command;
          try {
            m = JSON.parse(data) as Command;
          } catch {
            return;
          }
          // a file follows its command (sound, to listen)
          if (
            m.cmd === "open" ||
            m.cmd === "edit" ||
            m.cmd === "convert" ||
            m.cmd === "listen-read" ||
            m.cmd === "listen-stream"
          ) {
            incoming = m;
            return;
          }
          return void run(m).catch((e) => fail(m.id, e));
        }
        const m = incoming;
        incoming = null;
        if (m) void run(m, data).catch((e) => fail(m.id, e));
      },
      async closed() {
        trace(`page ${page} gone: closing ${[...docs].join(", ") || "nothing"}`);
        // its speech models may be let go
        listening?.drop(conn);
        for (const session of edits.values()) session.stop();
        edits.clear();
        await watching?.stop();
        for (const doc of docs) await powerpoint?.close(doc).catch(() => {});
      },
    };
  }

  function upgrade(req: IncomingMessage, socket: Duplex) {
    const origin = req.headers.origin;
    // the operator page presenting, for the remote on the local network (remote.ts)
    if (
      remote &&
      origin &&
      allowed.has(origin) &&
      req.url === "/remote-host" &&
      req.headers["sec-websocket-key"]
    ) {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
      return remote.hostConnected(req, socket);
    }
    if (!origin || !allowed.has(origin) || req.url !== "/ws" || !req.headers["sec-websocket-key"])
      return socket.destroy();
    const accept = createHash("sha1")
      .update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    let page: ReturnType<typeof connect> | undefined;
    const conn = webSocket(
      socket,
      (data) => page!.message(data),
      () => void page?.closed().catch(() => {}),
    );
    page = connect(conn);
  }

  return {
    /** A page is connected (a slideshow open, a file being edited): not the time to restart it. */
    busy: () => sockets.size > 0 || Boolean(remote?.busy()),
    /** Listens, once; resolves with the port (another program on it: rejects). */
    start: () =>
      new Promise<number>((resolve, reject) => {
        if (server) return resolve((server.address() as AddressInfo).port);
        const s = createServer(
          (req, res) =>
            void handle(req, res).catch((e) => {
              res.writeHead(500);
              res.end(String(e));
            }),
        );
        s.on("upgrade", upgrade);
        s.once("error", reject);
        s.listen(port, "127.0.0.1", () => {
          server = s;
          resolve((s.address() as AddressInfo).port);
        });
      }),
    stop: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        void remote?.stop();
        server ? server.close(() => resolve()) : resolve();
        server = null;
      }),
    port: () => (server ? (server.address() as AddressInfo).port : undefined),
    listening,
  };
}

/** What the companion is asked, and what it fails at, in a file of the tests' own (PRESENTER_COMPANION_TRACE). */
export function trace(line: string): void {
  const file = process.env.PRESENTER_COMPANION_TRACE;
  if (file) appendFileSync(file, `${new Date().toISOString().slice(11, 23)} ${line}\n`);
}
