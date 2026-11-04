// The remote, online (docs/remote.md, phase 3). Where the local network isn't possible (Wi-Fi
// that keeps devices apart, a wired computer, a firewall), a remote reaches the operator page
// presenting through this server. Like Presenter Companion's relay on the local network
// (apps/companion/remote.ts), it only passes messages: the operator page decides who's let in and
// what they may do.
//
// The operator page presenting, signed in to its account, holds
//   wss://…/api/remote/host?token=<its sign-in>&session=<its computer's id>&name=<what to call it>
// and says { t: "to", conn, msg }, { t: "bin", conn } then a binary message, { t: "drop", conn },
// { t: "name", name }; it is told { t: "open", conn, address, signedIn }, { t: "from", conn, msg },
// { t: "gone", conn }.
//
// A remote opens
//   wss://…/api/remote/ws?session=<id>[&token=<a sign-in to the same account: let in without pairing>]
// and says what it says to the operator page; it hears what the page says to it, and
// { t: "offline" } when that computer isn't connected (it tries again).
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { apiPath } from "./http.ts";
import { acceptWebSocket, type WebSocketConnection } from "./websocket.ts";

/** What the operator page says to the relay. */
type FromHost =
  | { t: "to"; conn: number; msg: unknown }
  | { t: "bin"; conn: number }
  | { t: "drop"; conn: number }
  | { t: "name"; name?: string };

interface Host {
  userId: number;
  name: string;
  /** When it connected: the newest is the likeliest one to control. */
  at: number;
  conn: WebSocketConnection;
}

interface Remote {
  conn: WebSocketConnection;
  session: string;
  userId: number | undefined;
  address: string;
}

export interface RemoteRelayOptions {
  /** The account a sign-in token is of, or null. */
  userOf: (token: string) => { id: number } | null;
  /** Who's connecting, for the operator page to see. */
  address: (req: IncomingMessage) => string;
}

export interface RemoteRelay {
  /** Takes a WebSocket request if it is the relay's; false if it isn't. */
  upgrade(req: IncomingMessage, socket: Duplex): boolean;
  /** An account's computers presenting, newest first: for a remote signed in to it, to pick one. */
  sessions(userId: number): { session: string; name: string }[];
}

const SESSION = /^[\w-]{8,64}$/;

export function createRemoteRelay({ userOf, address }: RemoteRelayOptions): RemoteRelay {
  /** The operator pages presenting, by their computer's session id. */
  const hosts = new Map<string, Host>();
  /** The remotes, by number. */
  const remotes = new Map<number, Remote>();
  let next = 0;
  const send = (conn: WebSocketConnection, m: unknown) => conn.text(JSON.stringify(m));

  function host(req: IncomingMessage, socket: Duplex, url: URL) {
    const user = userOf(url.searchParams.get("token") ?? "");
    const session = url.searchParams.get("session") ?? "";
    if (!user || !SESSION.test(session)) {
      socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n");
      return;
    }
    // A binary message from the page goes to the remote named by the "bin" before it.
    let awaiting: number | null = null;
    const h: Host = {
      userId: user.id,
      name: String(url.searchParams.get("name") ?? "A computer").slice(0, 60),
      at: Date.now(),
      conn: acceptWebSocket(
        req,
        socket,
        (data) => {
          if (typeof data !== "string") {
            if (awaiting !== null) remotes.get(awaiting)?.conn.binary(data);
            awaiting = null;
            return;
          }
          let m: FromHost;
          try {
            m = JSON.parse(data);
          } catch {
            return;
          }
          // What the computer is called, now known (or renamed): for a remote choosing between
          // the account's computers.
          if (m.t === "name") {
            h.name = String(m.name ?? "").slice(0, 60) || h.name;
            return;
          }
          const r = remotes.get(m.conn);
          if (!r || r.session !== session) return;
          if (m.t === "to") send(r.conn, m.msg);
          else if (m.t === "bin") awaiting = m.conn;
          else if (m.t === "drop") r.conn.close();
        },
        () => {
          if (hosts.get(session) !== h) return;
          hosts.delete(session);
          for (const r of remotes.values()) {
            if (r.session === session) send(r.conn, { t: "offline" });
          }
        },
      ),
    };
    // The same computer again (a reload): this one now.
    hosts.get(session)?.conn.close();
    hosts.set(session, h);
    // The remotes waiting for it say hello.
    for (const [id, r] of remotes) {
      if (r.session !== session) continue;
      send(h.conn, { t: "open", conn: id, address: r.address, signedIn: r.userId === h.userId });
      send(r.conn, { t: "again" });
    }
  }

  function remote(req: IncomingMessage, socket: Duplex, url: URL) {
    const session = url.searchParams.get("session") ?? "";
    if (!SESSION.test(session)) {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      return;
    }
    const id = ++next;
    const userId = userOf(url.searchParams.get("token") ?? "")?.id;
    const conn = acceptWebSocket(
      req,
      socket,
      (data) => {
        if (typeof data !== "string") return;
        let msg: unknown;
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
        const h = hosts.get(session);
        if (h) send(h.conn, { t: "gone", conn: id });
      },
    );
    const r: Remote = { conn, session, userId, address: address(req) };
    remotes.set(id, r);
    const h = hosts.get(session);
    if (h) {
      send(h.conn, {
        t: "open",
        conn: id,
        address: r.address,
        signedIn: userId !== undefined && userId === h.userId,
      });
    } else {
      send(conn, { t: "offline" });
    }
  }

  return {
    upgrade(req, socket) {
      const path = apiPath(new URL(req.url ?? "/", "http://x"));
      if (!req.headers["sec-websocket-key"]) return false;
      const url = new URL(req.url ?? "/", "http://x");
      if (path === "/api/remote/host") {
        host(req, socket, url);
        return true;
      }
      if (path === "/api/remote/ws") {
        remote(req, socket, url);
        return true;
      }
      return false;
    },
    sessions: (userId) =>
      [...hosts.entries()]
        .filter(([, h]) => h.userId === userId)
        .sort((a, b) => b[1].at - a[1].at)
        .map(([session, h]) => ({ session, name: h.name })),
  };
}
