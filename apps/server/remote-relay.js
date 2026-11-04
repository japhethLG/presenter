// The remote, online (docs/remote.md, phase 3): where the local network isn't
// possible (Wi-Fi that keeps devices apart, a wired computer, a firewall), a
// remote reaches the operator page presenting through this server. Like
// Presenter Companion's relay on the local network (apps/companion/remote.js),
// it only passes messages: the operator page decides who's let in and what
// they may do.
//
// The operator page presenting, signed in to its account, holds
//   wss://…/api/remote/host?token=<its sign-in>&session=<its computer's id>&name=<what to call it>
// and says { t: "to", conn, msg }, { t: "bin", conn } then a binary message, { t: "drop", conn }, { t: "name", name };
// it is told { t: "open", conn, address, signedIn }, { t: "from", conn, msg }, { t: "gone", conn }.
// A remote opens
//   wss://…/api/remote/ws?session=<id>[&token=<a sign-in to the same account: let in without pairing>]
// and says what it says to the operator page; it hears what the page says to it, and
// { t: "offline" } when that computer isn't connected (it tries again).
import { createHash } from "node:crypto";

/** Past this, a message is refused (a picture or video for a remote is the biggest). */
const MAX_MESSAGE = 64 << 20;

function handshake(req, socket) {
  const accept = createHash("sha1")
    .update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest("base64");
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
}

/** A connection's messages (text as a string, binary as a Buffer), pings answered; frames out. */
function webSocket(socket, onMessage, onClose) {
  let buffer = Buffer.alloc(0);
  let parts = [];
  let text = false;
  let size = 0;
  const frame = (opcode, payload) => {
    const n = payload.length;
    const head =
      n < 126
        ? Buffer.from([0x80 | opcode, n])
        : n < 65536
          ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
          : Buffer.concat([Buffer.from([0x80 | opcode, 127]), Buffer.alloc(8)]);
    if (n >= 65536) head.writeBigUInt64BE(BigInt(n), 2);
    if (!socket.destroyed) socket.write(Buffer.concat([head, payload]));
  };
  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = buffer[0] & 0x80;
      const opcode = buffer[0] & 0x0f;
      const masked = buffer[1] & 0x80;
      let length = buffer[1] & 0x7f;
      let at = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        at = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        at = 10;
      }
      if (length > MAX_MESSAGE || size + length > MAX_MESSAGE) return socket.destroy();
      const mask = masked ? buffer.subarray(at, at + 4) : null;
      if (masked) at += 4;
      if (buffer.length < at + length) return;
      const payload = Buffer.from(buffer.subarray(at, at + length));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      buffer = buffer.subarray(at + length);
      if (opcode === 8) return socket.end();
      if (opcode === 9) frame(10, payload);
      if (opcode === 1 || opcode === 2 || opcode === 0) {
        if (opcode !== 0) (parts = []), (text = opcode === 1), (size = 0);
        parts.push(payload);
        size += payload.length;
        if (fin) {
          const whole = Buffer.concat(parts);
          parts = [];
          size = 0;
          onMessage(text ? whole.toString("utf8") : whole);
        }
      }
    }
  });
  socket.on("close", onClose);
  socket.on("error", () => socket.destroy());
  // a quiet connection kept open through proxies: a ping now and then
  const ping = setInterval(() => frame(9, Buffer.alloc(0)), 25_000);
  socket.on("close", () => clearInterval(ping));
  return {
    text: (s) => frame(1, Buffer.from(s, "utf8")),
    binary: (b) => frame(2, b),
    close: () => socket.end(),
  };
}

/**
 * `userOf(token)`: the account a sign-in is of (its id), or null. `address(req)`:
 * who's connecting, for the operator page to see.
 */
export function createRemoteRelay({ userOf, address }) {
  /** The operator pages presenting, by their computer's session id. */
  const hosts = new Map();
  /** The remotes, by number. */
  const remotes = new Map();
  let next = 0;
  const send = (conn, m) => conn.text(JSON.stringify(m));

  function host(req, socket, url) {
    const user = userOf(url.searchParams.get("token") ?? "");
    const session = url.searchParams.get("session") ?? "";
    if (!user || !/^[\w-]{8,64}$/.test(session))
      return socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n");
    handshake(req, socket);
    let awaiting = null;
    const h = {
      userId: user.id,
      name: String(url.searchParams.get("name") ?? "A computer").slice(0, 60),
      at: Date.now(),
      conn: null,
    };
    h.conn = webSocket(
      socket,
      (data) => {
        if (typeof data !== "string") {
          if (awaiting !== null) remotes.get(awaiting)?.conn.binary(data);
          awaiting = null;
          return;
        }
        let m;
        try {
          m = JSON.parse(data);
        } catch {
          return;
        }
        // what the computer is called, now known (or renamed): for a remote choosing between the account's computers
        if (m.t === "name") return void (h.name = String(m.name ?? "").slice(0, 60) || h.name);
        const r = remotes.get(m.conn);
        if (!r || r.session !== session) return;
        if (m.t === "to") send(r.conn, m.msg);
        else if (m.t === "bin") awaiting = m.conn;
        else if (m.t === "drop") r.conn.close();
      },
      () => {
        if (hosts.get(session) !== h) return;
        hosts.delete(session);
        for (const r of remotes.values()) if (r.session === session) send(r.conn, { t: "offline" });
      },
    );
    // the same computer again (a reload): this one now
    hosts.get(session)?.conn.close();
    hosts.set(session, h);
    // the remotes waiting for it: they say hello
    for (const [id, r] of remotes)
      if (r.session === session)
        send(h.conn, { t: "open", conn: id, address: r.address, signedIn: r.userId === h.userId }),
          send(r.conn, { t: "again" });
  }

  function remote(req, socket, url) {
    const session = url.searchParams.get("session") ?? "";
    if (!/^[\w-]{8,64}$/.test(session)) return socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    handshake(req, socket);
    const id = ++next;
    const userId = userOf(url.searchParams.get("token") ?? "")?.id;
    const conn = webSocket(
      socket,
      (data) => {
        if (typeof data !== "string") return;
        let msg;
        try {
          msg = JSON.parse(data);
        } catch {
          return;
        }
        const h = hosts.get(session);
        if (h) send(h.conn, { t: "from", conn: id, msg });
        else send(conn, { t: "offline" });
      },
      () => {
        remotes.delete(id);
        hosts.get(session) && send(hosts.get(session).conn, { t: "gone", conn: id });
      },
    );
    const r = { conn, session, userId, address: address(req) };
    remotes.set(id, r);
    const h = hosts.get(session);
    if (h)
      send(h.conn, {
        t: "open",
        conn: id,
        address: r.address,
        signedIn: userId !== undefined && userId === h.userId,
      });
    else send(conn, { t: "offline" });
  }

  return {
    /** A WebSocket asked for: the relay's, or not this (false). */
    upgrade(req, socket) {
      const url = new URL(req.url, "http://x");
      const path = url.pathname.replace(/^.*?\/api\//, "/api/");
      if (!req.headers["sec-websocket-key"]) return false;
      if (path === "/api/remote/host") return (host(req, socket, url), true);
      if (path === "/api/remote/ws") return (remote(req, socket, url), true);
      return false;
    },
    /** An account's computers presenting, newest first: for a remote signed in to it, to pick one. */
    sessions: (userId) =>
      [...hosts.entries()]
        .filter(([, h]) => h.userId === userId)
        .sort((a, b) => b[1].at - a[1].at)
        .map(([session, h]) => ({ session, name: h.name })),
  };
}
