import type { IncomingMessage, ServerResponse } from "node:http";
import type { Ai } from "../ai/client.ts";
import type { Data } from "../data.ts";
import type { RemoteRelay } from "../remote-relay.ts";
import type { Queries } from "./queries.ts";

/** What every route handler shares: the data, the queries and the server's options. */
export interface ApiContext {
  data: Data;
  q: Queries;
  ai: Ai | null;
  /** Links to private addresses may be fetched (the tests serve their pictures locally). */
  allowPrivateFetch: boolean;
  now: () => number;
  relay: RemoteRelay;
  /** Wrong passwords by client address: after a few, it waits. */
  failures: Map<string, { count: number; at: number }>;
  /** Uses of the AI today, by account id. */
  aiUse: Map<number, { day: string; count: number }>;
}

/** The account a request is signed in to, and the token it used. */
export interface SignedInUser {
  id: number;
  name: string;
  token: string;
}

/** One request, as a handler sees it. */
export interface Exchange {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  /** The route's path pattern's captures, when it has any. */
  match: RegExpExecArray | null;
}

export type PublicHandler = (ctx: ApiContext, x: Exchange) => Promise<void> | void;
export type Handler = (ctx: ApiContext, x: Exchange, user: SignedInUser) => Promise<void> | void;

export interface Route<H> {
  method: string | string[];
  path: string | RegExp;
  handler: H;
}
