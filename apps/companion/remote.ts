// The remote, on the local network (docs/remote.md): phones, tablets and
// laptops on the church's network open http://<this computer>:7700 and
// control the service. This is only a relay: it serves the remote page the
// operator page gave it (always the operator's own version), and passes
// messages between each remote and the operator page presenting, without
// reading them. The operator page decides who may connect (pairing, device
// tokens) and what they can do.
//
// Its own listener on the network, offering only this: the companion's other
// server, with PowerPoint, Word, the speech models and files, stays on
// 127.0.0.1. On by itself only while an operator page has the remote on.
//
// The operator page connects at ws://127.0.0.1:<companion's port>/remote-host
// (companion.ts), and says:
//   { t: "host", on, output, name }   it presents, the remote on or off, its output window open or not
//   { t: "files", version, files: [{ path, type }] }, then each file as a binary message, in order
//   { t: "to", conn, msg }            a message for a remote; { t: "bin", conn } then a binary message for it
//   { t: "drop", conn }               that remote shut out
// and is told:
//   { t: "lan", port, urls, local, computer } | { t: "lan", error }   where the remote is to be found, or why it isn't
//   { t: "chosen", yes }               whether its messages are the ones relayed (one page presents for this computer)
//   { t: "open", conn, address } / { t: "from", conn, msg } / { t: "gone", conn }
import { createHash } from "node:crypto";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import type { AddressInfo, Socket } from "node:net";
import { hostname, networkInterfaces } from "node:os";
import type { Duplex } from "node:stream";
import type { Conn } from "./companion.ts";
import { webSocket } from "./companion.ts";
import type { createMdns } from "./mdns.ts";

/** What an operator page says (the header's list), as JSON. */
interface HostMessage {
  t: "host" | "files" | "to" | "bin" | "drop";
  on?: boolean;
  output?: boolean;
  name?: string;
  claim?: boolean;
  version?: string;
  files?: { path: string; type: string }[];
  conn?: number;
  msg?: unknown;
}

/** An operator page connected: what it said of itself, and when it last claimed. */
interface Host {
  on: boolean;
  output: boolean;
  name?: string;
  at: number;
}

/** A file of the remote page's: its type, and its bytes. */
interface RemoteFile {
  type: string;
  bytes: Buffer;
}

/** Waiting for binary messages from an operator page: the remote page's files, in order, or one for a remote. */
type Awaiting =
  | {
      kind: "files";
      list: { path: string; type: string }[];
      next: Map<string, RemoteFile>;
      version: string;
    }
  | { kind: "bin"; conn: number };

/** Where it listens unless told otherwise (PRESENTER_REMOTE_PORT). */
export const REMOTE_PORT = 7700;

const accept = (key: string | undefined) =>
  createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
const handshake = (req: IncomingMessage, socket: Duplex) =>
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept(req.headers["sec-websocket-key"])}\r\n\r\n`,
  );

/** What the computer is called, for a remote choosing between the account's computers: "Booth PC", "Japheth's MacBook Pro". */
export function computerName(): string {
  if (process.platform === "darwin")
    try {
      const name = execFileSync("scutil", ["--get", "ComputerName"], {
        encoding: "utf8",
        timeout: 2000,
      }).trim();
      if (name) return name.slice(0, 60);
    } catch {}
  return (
    hostname()
      .replace(/\.local$/i, "")
      .replace(/[-_]+/g, " ")
      .trim()
      .slice(0, 60) || "A computer"
  );
}

/** The addresses other devices on the network can reach: real networks first, then the rest (VPNs, virtual machines). */
export function lanAddresses(): string[] {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    (list ?? [])
      .filter((i) => i.family === "IPv4" && !i.internal)
      .map((i) => ({ name, address: i.address })),
  );
  const virtual = (n: string) =>
    /^(utun|tun|tap|vbox|vmnet|veth|docker|br-|bridge|zt|tailscale|wg|vEthernet|VirtualBox|VMware|Hyper-V)/i.test(
      n,
    );
  return [...all.filter((i) => !virtual(i.name)), ...all.filter((i) => virtual(i.name))].map(
    (i) => i.address,
  );
}

/** `mdns`: presenter.local (mdns.ts), answered while it listens on the network; none in the tests. */
export interface RemoteRelayOptions {
  port?: number;
  host?: string;
  log?: (message: string) => void;
  mdns?: ReturnType<typeof createMdns> | null;
}

export function createRemoteRelay({
  port = REMOTE_PORT,
  host = "0.0.0.0",
  log = () => {},
  mdns = null,
}: RemoteRelayOptions = {}) {
  let server: Server | null = null;
  let starting: Promise<void> | null = null;
  /** The operator pages connected: their connection, what they said of themselves, when they last claimed. */
  const hosts = new Map<Conn, Host>();
  let chosen: Conn | null = null;
  /** The remote page's files, as the chosen page gave them: by path, with their type. */
  let files = new Map<string, RemoteFile>();
  let version = "";
  /** The remotes connected, by number. */
  const remotes = new Map<number, { conn: Conn; address: string | undefined }>();
  let nextRemote = 0;

  const send = (conn: Conn, m: unknown) => conn.text(JSON.stringify(m));

  /** The page presenting for this computer: one with its output window open, else the last to say it presents. */
  function choose() {
    const on = [...hosts.entries()].filter(([, h]) => h.on);
    const pick =
      (on.filter(([, h]) => h.output).sort((a, b) => b[1].at - a[1].at)[0] ??
        on.sort((a, b) => b[1].at - a[1].at)[0])?.[0] ?? null;
    if (pick !== chosen) {
      chosen = pick;
      for (const [conn] of hosts) send(conn, { t: "chosen", yes: conn === chosen });
      // the remotes start again with the page now presenting: they say hello to it again
      for (const [id, r] of remotes) {
        if (!chosen) r.conn.close();
        else {
          send(chosen, { t: "open", conn: id, address: r.address });
          send(r.conn, { t: "again" });
        }
      }
    }
    if (chosen) void listen();
    else void stopListening();
  }

  async function listen() {
    if (server || starting) return starting;
    starting = new Promise<void>((resolve) => {
      const s = createServer(serve);
      s.on("upgrade", upgradeRemote);
      s.once("error", (e: NodeJS.ErrnoException) => {
        starting = null;
        log(`remote: can't listen on ${port}: ${e.message}`);
        for (const [conn] of hosts)
          send(conn, {
            t: "lan",
            error:
              e.code === "EADDRINUSE" ? `Port ${port} is taken by another program.` : e.message,
          });
        resolve();
      });
      s.listen(port, host, () => {
        server = s;
        starting = null;
        // presenter.local, while it listens (mdns.ts)
        void mdns?.start().then((named) => {
          local = named ? `http://${mdns.name}:${(s.address() as AddressInfo).port}/` : undefined;
          for (const [conn] of hosts) send(conn, lanMessage());
        });
        for (const [conn] of hosts) send(conn, lanMessage());
        resolve();
      });
    });
    return starting;
  }

  /** Where the remote is: the addresses, and presenter.local when answered for. */
  let local: string | undefined;
  const computer = computerName();
  const lanMessage = () => {
    const at = (server!.address() as AddressInfo).port;
    return {
      t: "lan",
      port: at,
      urls: (host === "0.0.0.0" ? lanAddresses() : [host]).map((ip) => `http://${ip}:${at}/`),
      local,
      computer,
    };
  };

  async function stopListening() {
    mdns?.stop();
    local = undefined;
    for (const r of remotes.values()) r.conn.close();
    remotes.clear();
    if (!server) return;
    const s = server;
    server = null;
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }

  /** The remote page and its files; nothing else. */
  function serve(req: IncomingMessage, res: ServerResponse) {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    const file = files.get(path === "/" ? "/remote.html" : path);
    if (req.method !== "GET" || !file) {
      res.writeHead(file ? 405 : 404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end(
        files.size
          ? "Not here."
          : "The remote isn't ready: open Presenter on the presenting computer.",
      );
    }
    res.writeHead(200, {
      "Content-Type": file.type,
      "Content-Length": file.bytes.length,
      "Cache-Control":
        path === "/" || path.endsWith(".html") ? "no-store" : "max-age=31536000, immutable",
    });
    res.end(file.bytes);
  }

  /** A remote's connection: only from the remote page this serves (its address the one it asked for), relayed to the page presenting. */
  function upgradeRemote(req: IncomingMessage, socket: Duplex) {
    const origin = req.headers.origin;
    if (
      req.url !== "/ws" ||
      !req.headers["sec-websocket-key"] ||
      !origin ||
      origin !== `http://${req.headers.host}` ||
      !chosen
    )
      return socket.destroy();
    handshake(req, socket);
    const id = ++nextRemote;
    const address = (socket as Socket).remoteAddress;
    const conn = webSocket(
      socket,
      (data) => {
        // a remote says only JSON
        if (typeof data !== "string" || !chosen) return;
        let msg: unknown;
        try {
          msg = JSON.parse(data);
        } catch {
          return;
        }
        send(chosen, { t: "from", conn: id, msg });
      },
      () => {
        remotes.delete(id);
        if (chosen) send(chosen, { t: "gone", conn: id });
      },
    );
    remotes.set(id, { conn, address });
    send(chosen, { t: "open", conn: id, address });
  }

  /** An operator page's connection, from the companion's own server (127.0.0.1, its origin checked there). */
  function hostConnected(req: IncomingMessage, socket: Duplex) {
    handshake(req, socket);
    let awaiting: Awaiting | null = null;
    const conn = webSocket(
      socket,
      (data) => {
        if (typeof data !== "string") {
          // a file of the remote page's, in the order announced; or a file for a remote
          if (awaiting?.kind === "files") {
            const f = awaiting.list.shift();
            if (f) awaiting.next.set(f.path, { type: f.type, bytes: data });
            if (!awaiting.list.length) {
              if (conn === chosen || !files.size) {
                files = awaiting.next;
                version = awaiting.version;
              }
              awaiting = null;
            }
          } else if (awaiting?.kind === "bin") {
            if (conn === chosen) remotes.get(awaiting.conn)?.conn.binary(data);
            awaiting = null;
          }
          return;
        }
        let m: HostMessage;
        try {
          m = JSON.parse(data) as HostMessage;
        } catch {
          return;
        }
        if (m.t === "host") {
          hosts.set(conn, {
            on: Boolean(m.on),
            output: Boolean(m.output),
            name: m.name,
            at: m.claim || !hosts.has(conn) ? Date.now() : hosts.get(conn)!.at,
          });
          choose();
          if (server && m.on) send(conn, lanMessage());
        } else if (m.t === "files") {
          // the same version as served: nothing to take
          if (m.version === version && files.size) return send(conn, { t: "files", have: true });
          awaiting = { kind: "files", list: [...m.files!], next: new Map(), version: m.version! };
          if (!awaiting.list.length) awaiting = null;
        } else if (conn !== chosen) {
          // only the page presenting speaks to the remotes
        } else if (m.t === "to") remotes.get(m.conn!) && send(remotes.get(m.conn!)!.conn, m.msg);
        else if (m.t === "bin") awaiting = { kind: "bin", conn: m.conn! };
        else if (m.t === "drop") remotes.get(m.conn!)?.conn.close();
      },
      () => {
        hosts.delete(conn);
        choose();
      },
    );
    hosts.set(conn, { on: false, output: false, at: Date.now() });
    send(conn, { t: "chosen", yes: false });
  }

  return {
    hostConnected,
    /** Something uses it now (a remote connected): not the time to restart. */
    busy: () => remotes.size > 0,
    async stop() {
      for (const [conn] of hosts) conn.close();
      hosts.clear();
      chosen = null;
      await stopListening();
    },
    /** For the tests: where it listens. */
    port: () => (server ? (server.address() as AddressInfo).port : undefined),
  };
}
