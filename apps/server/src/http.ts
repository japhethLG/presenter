import type { IncomingMessage, ServerResponse } from "node:http";

/** The largest JSON body the API reads. */
const MAX_JSON = 64 * 1024 * 1024;

/** An error with the HTTP status to answer it with; its message is shown to the client. */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Answers with a JSON body; API answers are never cached. */
export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

/** Reads a request's JSON body, refusing one over 64 MB. */
export async function readJson<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_JSON) throw new HttpError(413, "too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
  } catch {
    throw new HttpError(400, "not JSON");
  }
}

/** The client's address: behind the proxy, the first in X-Forwarded-For. */
export function clientAddress(req: IncomingMessage): string {
  return String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress)
    .split(",")[0]!
    .trim();
}

/** A request's path from `/api/` on, whatever prefix the proxy serves it under. */
export function apiPath(url: URL): string {
  return url.pathname.replace(/^.*?\/api\//, "/api/");
}

/** A Node.js system error's code, if it has one. */
export function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}
