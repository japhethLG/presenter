import { pipeline } from "node:stream/promises";
import { HttpError, readJson, sendJson } from "../../http.ts";
import { FETCH_MAX, fetchPublic, OEMBED } from "../../links.ts";
import type { Handler } from "../context.ts";

/** A link fetched for the account, passed on as it comes: a picture or video to keep in the library. */
export const fetchLink: Handler = async (ctx, { req, res }) => {
  const { url } = await readJson(req);
  if (typeof url !== "string") throw new HttpError(400, "url: expected an address");
  const from = await fetchPublic(url, { allowPrivate: ctx.allowPrivateFetch });
  const size = Number(from.headers["content-length"] ?? 0);
  if (size > FETCH_MAX) {
    from.destroy();
    throw new HttpError(413, "too large (over 1 GB)");
  }
  res.writeHead(200, {
    "Content-Type": from.headers["content-type"] ?? "application/octet-stream",
    "Cache-Control": "no-store",
    ...(size ? { "Content-Length": size } : {}),
  });
  let seen = 0;
  from.on("data", (chunk: Buffer) => {
    seen += chunk.length;
    if (seen > FETCH_MAX) {
      from.destroy();
      res.destroy();
    }
  });
  await pipeline(from, res);
};

/** A video link's title and still picture, from its site; always answers, with nothing when the site doesn't. */
export const linkInfo: Handler = async (ctx, { req, res }) => {
  const { url } = await readJson(req);
  let host = "";
  try {
    host = new URL(String(url)).hostname.replace(/^(www|m)\./, "");
  } catch {
    return sendJson(res, 200, {});
  }
  const provider = OEMBED.find(([re]) => re.test(host));
  if (!provider) return sendJson(res, 200, {});
  try {
    const from = await fetchPublic(provider[1] + encodeURIComponent(String(url)), {
      allowPrivate: ctx.allowPrivateFetch,
      timeout: 8000,
    });
    let body = "";
    for await (const chunk of from) {
      body += chunk;
      if (body.length > 1024 * 1024) throw new Error("too long");
    }
    const info = JSON.parse(body);
    sendJson(res, 200, {
      ...(typeof info.title === "string" ? { title: info.title.slice(0, 200) } : {}),
      ...(typeof info.thumbnail_url === "string" && info.thumbnail_url.startsWith("https://")
        ? { thumbnail: info.thumbnail_url }
        : {}),
    });
  } catch {
    sendJson(res, 200, {});
  }
};
