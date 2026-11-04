// The HTTP API: accounts, each with its own library, and the files the libraries use. Browsers
// and the desktop app keep a copy of everything and sync with it (apps/web/src/shared/data/sync.ts); the live
// output never waits on it.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { tokenHash } from "../accounts.ts";
import { type Ai, socketAi } from "../ai/client.ts";
import type { Data } from "../data.ts";
import { apiPath, clientAddress, errorCode, HttpError, sendJson } from "../http.ts";
import { createRemoteRelay } from "../remote-relay.ts";
import type {
  ApiContext,
  Exchange,
  Handler,
  PublicHandler,
  Route,
  SignedInUser,
} from "./context.ts";
import { prepareQueries } from "./queries.ts";
import { changePassword, login, logout, logoutOthers, me } from "./routes/account.ts";
import { aiSlides, aiTemplate } from "./routes/ai.ts";
import { getFile, missingFiles, putFile } from "./routes/files.ts";
import { fetchLink, linkInfo } from "./routes/links.ts";
import { remoteSessions } from "./routes/remote.ts";
import { publicSongs } from "./routes/songs.ts";
import { changes, getDoc, putDocs } from "./routes/sync.ts";

/** Routes anyone may use. */
const PUBLIC_ROUTES: Route<PublicHandler>[] = [
  { method: "POST", path: "/api/login", handler: login },
  { method: "GET", path: "/api/public/songs", handler: publicSongs },
];

/** Routes for a signed-in account (any other request is answered 401 when not signed in). */
const ROUTES: Route<Handler>[] = [
  { method: "GET", path: "/api/me", handler: me },
  { method: "POST", path: "/api/password", handler: changePassword },
  { method: "GET", path: "/api/remote/sessions", handler: remoteSessions },
  { method: "POST", path: "/api/fetch", handler: fetchLink },
  { method: "POST", path: "/api/ai/slides", handler: aiSlides },
  { method: "POST", path: "/api/ai/template", handler: aiTemplate },
  { method: "POST", path: "/api/link-info", handler: linkInfo },
  { method: "POST", path: "/api/logout-others", handler: logoutOthers },
  { method: "POST", path: "/api/logout", handler: logout },
  { method: "GET", path: "/api/changes", handler: changes },
  { method: "POST", path: "/api/docs", handler: putDocs },
  { method: "GET", path: /^\/api\/docs\/(\w+)\/(.+)$/, handler: getDoc },
  { method: "POST", path: "/api/files/missing", handler: missingFiles },
  { method: "PUT", path: /^\/api\/files\/([0-9a-f]{64})$/, handler: putFile },
  { method: ["GET", "HEAD"], path: /^\/api\/files\/([0-9a-f]{64})$/, handler: getFile },
];

/** The route for a request and its path's captures, if any matches. */
function findRoute<H>(routes: Route<H>[], method: string, path: string) {
  for (const route of routes) {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    if (!methods.includes(method)) continue;
    if (typeof route.path === "string") {
      if (route.path === path) return { route, match: null };
      continue;
    }
    const match = route.path.exec(path);
    if (match) return { route, match };
  }
  return null;
}

export interface ApiOptions {
  /** Links to private addresses may be fetched: for the tests, which serve their pictures locally. */
  allowPrivateFetch?: boolean;
  /**
   * Runs Claude for a job and resolves to its output. By default the helper on
   * PRESENTER_AI_SOCKET, or none; the tests give a stand-in.
   */
  ai?: Ai | null;
  now?: () => number;
}

export type Api = ((req: IncomingMessage, res: ServerResponse) => Promise<void>) & {
  /** WebSockets: the remote's relay; any other is closed. */
  upgrade(req: IncomingMessage, socket: Duplex): void;
};

export function createApi(
  data: Data,
  {
    allowPrivateFetch = false,
    ai = process.env.PRESENTER_AI_SOCKET ? socketAi(process.env.PRESENTER_AI_SOCKET) : null,
    now = Date.now,
  }: ApiOptions = {},
): Api {
  const q = prepareQueries(data.db);
  const userOfToken = (token: string) => q.token.get(tokenHash(token)) ?? null;
  const ctx: ApiContext = {
    data,
    q,
    ai,
    allowPrivateFetch,
    now,
    failures: new Map(),
    aiUse: new Map(),
    // The remote, online: a relay between remotes and the operator page presenting.
    relay: createRemoteRelay({
      userOf: (token) => (token ? userOfToken(token) : null),
      address: clientAddress,
    }),
  };

  function signedIn(req: IncomingMessage): SignedInUser {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    const user = token && userOfToken(token);
    if (!token || !user) throw new HttpError(401, "not signed in");
    return { ...user, token };
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    // The desktop app calls from its own origin (app://presenter), with a token, never cookies.
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, OPTIONS");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204).end();
        return;
      }
      const url = new URL(req.url ?? "/", "http://x");
      const path = apiPath(url);
      const method = req.method ?? "GET";
      const open = findRoute(PUBLIC_ROUTES, method, path);
      if (open) {
        await open.route.handler(ctx, { req, res, url, match: open.match });
        return;
      }
      const user = signedIn(req);
      const found = findRoute(ROUTES, method, path);
      if (!found) throw new HttpError(404, "not found");
      const exchange: Exchange = { req, res, url, match: found.match };
      await found.route.handler(ctx, exchange, user);
    } catch (e) {
      // A client that went away mid-request is not the server's problem.
      if (!(e instanceof HttpError) && errorCode(e) !== "ECONNRESET") console.error(e);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      // The rest of an unread upload is dropped with the connection.
      res.setHeader("Connection", "close");
      const status = (e as { status?: number }).status ?? 500;
      sendJson(res, status, { error: e instanceof HttpError ? e.message : "server error" });
    }
  }

  return Object.assign(handle, {
    upgrade(req: IncomingMessage, socket: Duplex) {
      if (!ctx.relay.upgrade(req, socket)) socket.destroy();
    },
  });
}
