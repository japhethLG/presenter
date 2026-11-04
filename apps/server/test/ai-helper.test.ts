import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runClaude, startHelper } from "../src/ai/helper.ts";

// a stand-in for the Claude CLI: it records how it was called and answers as told
const dir = mkdtempSync(join(tmpdir(), "presenter-ai-test-"));
const fake = join(dir, "claude");
writeFileSync(
  fake,
  `#!/usr/bin/env node
const fs = require("fs");
let input = "";
process.stdin.on("data", (d) => (input += d)).on("end", () => {
  fs.writeFileSync(${JSON.stringify(join(dir, "called.json"))}, JSON.stringify({ args: process.argv.slice(2), input, cwd: process.cwd() }));
  if (input === "fail") return console.log(JSON.stringify({ is_error: true, result: "Not logged in" }));
  if (input === "garbage") return console.log("oops");
  if (input === "slow") return setTimeout(() => {}, 10_000);
  console.log(JSON.stringify({ is_error: false, structured_output: { said: input } }));
});
`,
);
chmodSync(fake, 0o755);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const job = { system: "Be brief.", prompt: "hello", schema: { type: "object" } };

describe("the AI helper", () => {
  it("runs Claude with no tools, settings, MCP or skills, in an empty folder, with the prompt on stdin", async () => {
    expect(await runClaude(job, { claude: fake })).toEqual({ said: "hello" });
    const called = JSON.parse(readFileSync(join(dir, "called.json"), "utf8"));
    expect(called.args).toEqual([
      "-p",
      "--tools",
      "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--no-session-persistence",
      "--output-format",
      "json",
      "--model",
      "opus",
      "--system-prompt",
      "Be brief.",
      "--json-schema",
      '{"type":"object"}',
    ]);
    expect(called.input).toBe("hello");
    expect(called.cwd).toContain("presenter-ai-");
  });

  it("says what went wrong", async () => {
    await expect(runClaude({ ...job, prompt: "fail" }, { claude: fake })).rejects.toThrow(
      "Claude: Not logged in",
    );
    await expect(runClaude({ ...job, prompt: "garbage" }, { claude: fake })).rejects.toThrow(
      "Claude gave no answer",
    );
    await expect(
      runClaude({ ...job, prompt: "slow" }, { claude: fake, timeoutMs: 300 }),
    ).rejects.toThrow("Claude took too long");
    await expect(runClaude(job, { claude: join(dir, "missing") })).rejects.toThrow(
      "can't start Claude",
    );
  });

  it("serves it over a Unix socket", async () => {
    const socket = join(dir, "ai.sock");
    const server = await startHelper(socket, { claude: fake });
    const post = (body: object) =>
      new Promise<{ status: number | undefined; body: unknown }>((resolve, reject) => {
        const req = request({ socketPath: socket, path: "/run", method: "POST" }, (res) => {
          let text = "";
          res
            .on("data", (d) => (text += d))
            .on("end", () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
        });
        req.on("error", reject);
        req.end(JSON.stringify(body));
      });
    try {
      expect(await post(job)).toEqual({ status: 200, body: { output: { said: "hello" } } });
      expect((await post({ prompt: "x" })).status).toBe(400);
      expect(await post({ ...job, prompt: "fail" })).toEqual({
        status: 502,
        body: { error: "Claude: Not logged in" },
      });
    } finally {
      server.close();
    }
  });
});
