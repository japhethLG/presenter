import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { passwordMatches, setPassword, songsAccount, tokenHash } from "../../accounts.ts";
import { clientAddress, HttpError, readJson, sendJson } from "../../http.ts";
import type { ApiContext, Handler, PublicHandler } from "../context.ts";

/** After this many wrong passwords from one address, it waits LOCK_MS. */
const MAX_TRIES = 10;
const LOCK_MS = 10 * 60 * 1000;

/** The account, if the password is right; wrong ones count against the address, here and in a password change alike. */
function checkPassword(ctx: ApiContext, req: IncomingMessage, name: unknown, password: unknown) {
  const from = clientAddress(req);
  const tries = ctx.failures.get(from);
  if (tries && tries.count >= MAX_TRIES && Date.now() - tries.at < LOCK_MS) {
    throw new HttpError(429, "too many wrong passwords; try again in a few minutes");
  }
  const user = typeof name === "string" ? ctx.q.user.get(name.trim()) : undefined;
  if (!user || typeof password !== "string" || !passwordMatches(user.password, password)) {
    const recent = tries && Date.now() - tries.at < LOCK_MS ? tries.count : 0;
    ctx.failures.set(from, { count: recent + 1, at: Date.now() });
    throw new HttpError(403, "wrong user name or password");
  }
  ctx.failures.delete(from);
  return user;
}

export const login: PublicHandler = async (ctx, { req, res }) => {
  const { name, password } = await readJson(req);
  const user = checkPassword(ctx, req, name, password);
  const token = randomBytes(32).toString("base64url");
  ctx.q.addToken.run(tokenHash(token), user.id, Date.now());
  sendJson(res, 200, { token, name: user.name });
};

export const me: Handler = (ctx, { res }, user) => {
  sendJson(res, 200, {
    name: user.name,
    created: ctx.q.user.get(user.name)!.created,
    devices: ctx.q.devices.get(user.id)!.n,
    songsPage: songsAccount(ctx.data)?.id === user.id,
  });
};

/** A new password, given the current one; the other devices are signed out, this one stays in. */
export const changePassword: Handler = async (ctx, { req, res }, user) => {
  const { current, password } = await readJson(req);
  if (typeof password !== "string" || password.length < 8) {
    throw new HttpError(400, "a password needs at least 8 characters");
  }
  try {
    checkPassword(ctx, req, user.name, current);
  } catch (e) {
    throw e instanceof HttpError && e.status === 403
      ? new HttpError(403, "the current password is wrong")
      : e;
  }
  setPassword(ctx.data, user.name, password, tokenHash(user.token));
  sendJson(res, 200, { ok: true });
};

export const logout: Handler = (ctx, { res }, user) => {
  ctx.q.dropToken.run(tokenHash(user.token));
  sendJson(res, 200, { ok: true });
};

/** Signs out every other device of the account. */
export const logoutOthers: Handler = (ctx, { res }, user) => {
  ctx.q.dropOthers.run(user.id, tokenHash(user.token));
  sendJson(res, 200, { ok: true });
};
