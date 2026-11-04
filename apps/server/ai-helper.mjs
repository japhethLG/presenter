// Runs Claude for the sync server: a small service on the host (systemd user
// unit presenter-ai, deploy/presenter-ai.service), because the Claude Code CLI
// signed in there is not inside the server's container. It listens on a Unix
// socket the container mounts, so no port is opened.
//
//   POST /run  { system, prompt, schema, model? }  →  { output }   (output matches schema)
//
// Claude runs with no tools, no settings, no MCP servers and no skills, in an
// empty folder: it can only answer. One request at a time.
//
// For testing, before moving to an API key (docs/roadmap.md, "AI"): Anthropic's
// terms don't allow a Pro or Max plan to serve other people's requests.
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_PROMPT = 400_000;
const TIMEOUT_MS = 240_000;

/** Runs `claude -p` once; resolves to its structured output. */
export function runClaude(
  { system, prompt, schema, model = "opus" },
  { claude = join(homedir(), ".local/bin/claude"), timeoutMs = TIMEOUT_MS } = {},
) {
  return new Promise((resolve, reject) => {
    const cwd = mkdtempSync(join(tmpdir(), "presenter-ai-"));
    const args = [
      "-p",
      "--tools",
      "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--no-session-persistence",
      "--output-format",
      "json",
      "--model",
      model,
      "--system-prompt",
      system,
      "--json-schema",
      JSON.stringify(schema),
    ];
    const child = spawn(claude, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.on(
      "error",
      (e) => (
        clearTimeout(timer),
        rmSync(cwd, { recursive: true, force: true }),
        reject(new Error(`can't start Claude (${e.code ?? e.message})`))
      ),
    );
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      rmSync(cwd, { recursive: true, force: true });
      if (signal) return reject(new Error("Claude took too long"));
      let result;
      try {
        result = JSON.parse(out);
      } catch {
        return reject(
          new Error(`Claude gave no answer (${code}): ${(err || out).trim().slice(0, 200)}`),
        );
      }
      if (result.is_error || !result.structured_output)
        return reject(new Error(`Claude: ${String(result.result ?? "no answer").slice(0, 200)}`));
      resolve(result.structured_output);
    });
    child.stdin.end(prompt);
  });
}

/** The service: one request at a time, over the socket. */
export function startHelper(socket, options = {}) {
  let queue = Promise.resolve();
  const server = createServer(async (req, res) => {
    const send = (status, body) => (
      res.writeHead(status, { "Content-Type": "application/json" }), res.end(JSON.stringify(body))
    );
    if (req.method !== "POST" || req.url !== "/run") return send(404, { error: "not found" });
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > MAX_PROMPT + 100_000) return send(413, { error: "too large" });
    }
    let job;
    try {
      job = JSON.parse(body);
    } catch {
      return send(400, { error: "not JSON" });
    }
    if (
      typeof job.system !== "string" ||
      typeof job.prompt !== "string" ||
      typeof job.schema !== "object" ||
      job.prompt.length > MAX_PROMPT
    )
      return send(400, { error: "expected system, prompt and schema" });
    const run = queue.then(() => runClaude(job, options));
    queue = run.catch(() => {});
    try {
      send(200, { output: await run });
    } catch (e) {
      send(502, { error: e.message });
    }
  });
  mkdirSync(dirname(socket), { recursive: true });
  rmSync(socket, { force: true });
  return new Promise((r) => server.listen(socket, () => (chmodSync(socket, 0o600), r(server))));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const socket =
    process.env.PRESENTER_AI_SOCKET ?? join(homedir(), ".local/share/presenter-ai/ai.sock");
  await startHelper(socket, process.env.CLAUDE_BIN ? { claude: process.env.CLAUDE_BIN } : {});
  console.log(`presenter-ai on ${socket}`);
}
