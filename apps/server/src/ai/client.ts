import { request as httpRequest } from "node:http";
import { errorCode, HttpError } from "../http.ts";

/** A request to Claude: answered with structured output matching `schema`. */
export interface AiJob {
  system: string;
  prompt: string;
  schema: object;
}

/** Runs Claude for a job and resolves to its output. */
export type Ai = (job: AiJob) => Promise<unknown>;

/** Claude through the helper listening on this machine's Unix socket (ai-helper.ts). */
export function socketAi(socket: string): Ai {
  return (job) =>
    new Promise((resolve, reject) => {
      const req = httpRequest(
        { socketPath: socket, path: "/run", method: "POST", timeout: 300_000 },
        (res) => {
          let text = "";
          res
            .on("data", (d) => {
              text += d;
            })
            .on("end", () => {
              let body: { output?: unknown; error?: string };
              try {
                body = JSON.parse(text);
              } catch {
                return reject(new HttpError(502, "the AI helper gave no answer"));
              }
              if (res.statusCode === 200) resolve(body.output);
              else reject(new HttpError(502, body.error ?? "the AI helper failed"));
            });
        },
      );
      req.on("timeout", () => req.destroy(new HttpError(504, "the AI took too long")));
      req.on("error", (e) => {
        if (e instanceof HttpError) return reject(e);
        const code = errorCode(e);
        reject(
          new HttpError(
            503,
            code === "ENOENT" || code === "ECONNREFUSED"
              ? "AI isn't set up on this server"
              : `the AI helper: ${code ?? e.message}`,
          ),
        );
      });
      req.end(JSON.stringify(job));
    });
}
