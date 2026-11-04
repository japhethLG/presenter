import { createHash, randomBytes } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { filePath, HASH } from "../../data.ts";
import { HttpError, readJson, sendJson } from "../../http.ts";
import type { Handler } from "../context.ts";

/** The largest file an account may upload. */
const MAX_FILE = 4 * 1024 * 1024 * 1024;

/**
 * An upload, named by its SHA-256. Files are stored once, and an account can read only the files
 * it has uploaded.
 */
export const putFile: Handler = async (ctx, { req, res, match }, user) => {
  const hash = match![1]!;
  const { dir } = ctx.data;
  if (Number(req.headers["content-length"] ?? 0) > MAX_FILE) throw new HttpError(413, "too large");
  if (existsSync(filePath(dir, hash))) {
    // Already here (another account's, or an earlier try): the bytes must still match.
    const sum = createHash("sha256");
    for await (const chunk of req) sum.update(chunk);
    if (sum.digest("hex") !== hash) throw new HttpError(400, "the file does not match its name");
  } else {
    const tmp = join(dir, "files", "tmp", `${hash}.${randomBytes(4).toString("hex")}`);
    const sum = createHash("sha256");
    let size = 0;
    try {
      await pipeline(
        req,
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            size += chunk.length;
            if (size > MAX_FILE) throw new HttpError(413, "too large");
            sum.update(chunk);
            yield chunk;
          }
        },
        createWriteStream(tmp),
      );
      if (sum.digest("hex") !== hash) throw new HttpError(400, "the file does not match its name");
      // The owner first: removeUser and cleanFiles delete files nobody owns.
      ctx.q.addFile.run(user.id, hash, ctx.now());
      renameSync(tmp, filePath(dir, hash));
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  ctx.q.addFile.run(user.id, hash, ctx.now());
  sendJson(res, 200, { ok: true });
};

/** Which of these files the account has not uploaded yet. */
export const missingFiles: Handler = async (ctx, { req, res }, user) => {
  const { hashes } = await readJson<{ hashes?: unknown[] }>(req);
  if (!Array.isArray(hashes)) throw new HttpError(400, "hashes: expected a list");
  const missing: string[] = [];
  for (const h of hashes) {
    if (typeof h !== "string" || !HASH.test(h)) continue;
    // One the server has is used now: its record is about to come, so it isn't cleaned away meanwhile.
    if (ctx.q.hasFile.get(user.id, h) && existsSync(filePath(ctx.data.dir, h))) {
      ctx.q.touchFile.run(ctx.now(), user.id, h);
    } else {
      missing.push(h);
    }
  }
  sendJson(res, 200, { missing });
};

export const getFile: Handler = (ctx, { req, res, match }, user) => {
  const path = filePath(ctx.data.dir, match![1]!);
  if (!ctx.q.hasFile.get(user.id, match![1]!) || !existsSync(path)) {
    throw new HttpError(404, "no such file");
  }
  res.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Length": statSync(path).size,
    "Cache-Control": "private, max-age=31536000, immutable",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(path).pipe(res);
};
