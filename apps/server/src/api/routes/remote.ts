import { sendJson } from "../../http.ts";
import type { Handler } from "../context.ts";

/** The account's computers with the remote on, for a remote signed in to it to choose one. */
export const remoteSessions: Handler = (ctx, { res }, user) => {
  sendJson(res, 200, { sessions: ctx.relay.sessions(user.id) });
};
