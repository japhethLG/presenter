// Fetching a link for an account: a picture or video on another site, or a video's title and
// still picture. Requests never reach this machine, its private networks or the services beside it.
import { type LookupAddress, type LookupAllOptions, lookup as dnsLookup } from "node:dns";
import { type IncomingMessage, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { errorCode, HttpError } from "./http.ts";

/** The largest file fetched for an account. */
export const FETCH_MAX = 1024 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 120_000;

/** Addresses a link must never reach: this machine, its private networks, the others' services beside it. */
export function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a = 0, b = 0] = address.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = address.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return isPrivateAddress(mapped[1]!);
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || /^ff/.test(v6);
}

/**
 * Resolves a host for a request, refusing private addresses. It is checked as the connection is
 * made, so a name can't change in between.
 */
const publicLookup =
  (allowPrivate: boolean): LookupFunction =>
  (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true } as LookupAllOptions, (err, addresses) => {
      if (err) return callback(err, "", 0);
      const list = addresses as LookupAddress[];
      const bad = !allowPrivate && list.find((a) => isPrivateAddress(a.address));
      if (bad) {
        const error = Object.assign(new Error(`${hostname} is a private address`), {
          code: "EPRIVATE",
        });
        return callback(error, "", 0);
      }
      if (options.all) return (callback as (e: null, a: LookupAddress[]) => void)(null, list);
      callback(null, list[0]!.address, list[0]!.family);
    });
  };

export interface FetchOptions {
  redirects?: number;
  /** For tests only: the tests serve their pictures locally. */
  allowPrivate?: boolean;
  timeout?: number;
}

/** GETs a public http(s) address, following up to 3 redirects (each checked); resolves to the response. */
export function fetchPublic(
  link: string,
  { redirects = 3, allowPrivate = false, timeout = FETCH_TIMEOUT_MS }: FetchOptions = {},
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      return reject(new HttpError(400, "not a web address"));
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return reject(new HttpError(400, "only http and https links"));
    }
    const literal = url.hostname.replace(/^\[|\]$/g, "");
    if (!allowPrivate && isIP(literal) && isPrivateAddress(literal)) {
      return reject(new HttpError(400, "a private address"));
    }
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = request(
      url,
      {
        lookup: publicLookup(allowPrivate),
        headers: { "User-Agent": "Presenter (church presentation app)", Accept: "*/*" },
        timeout,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (!redirects) return reject(new HttpError(502, "too many redirects"));
          const next = new URL(res.headers.location, url).href;
          return resolve(fetchPublic(next, { redirects: redirects - 1, allowPrivate, timeout }));
        }
        if (status !== 200) {
          res.resume();
          return reject(new HttpError(502, `the site answered ${status}`));
        }
        resolve(res);
      },
    );
    req.on("timeout", () => req.destroy(new HttpError(504, "the site took too long")));
    req.on("error", (e) => {
      if (e instanceof HttpError) return reject(e);
      const code = errorCode(e);
      reject(
        code === "EPRIVATE"
          ? new HttpError(400, "a private address")
          : new HttpError(502, `can't reach the site (${code ?? e.message})`),
      );
    });
    req.end();
  });
}

/** Where video sites describe a link (oEmbed): its title and still picture. */
export const OEMBED: [host: RegExp, endpoint: string][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, "https://www.youtube.com/oembed?format=json&url="],
  [/(^|\.)vimeo\.com$/, "https://vimeo.com/api/oembed.json?url="],
  [/(^|\.)dailymotion\.com$|^dai\.ly$/, "https://www.dailymotion.com/services/oembed?url="],
  [/(^|\.)tiktok\.com$/, "https://www.tiktok.com/oembed?url="],
];
