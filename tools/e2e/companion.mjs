// End-to-end test of Presenter Companion (apps/companion) as an app: in the
// tests' mode (PRESENTER_TEST=1: no menu bar icon, no login item, nothing of
// the system's touched), on a port and with a profile of its own.
//
//   node tools/e2e/companion.mjs                                                   the app from the repository
//   E2E_COMPANION_APP="release/…/Presenter Companion.app" node tools/e2e/companion.mjs   a packaged one
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright-core";
import { expect, expectEqual, root, run, unregisterBuilds } from "./lib.mjs";

const PORT = 47393;
const profile = mkdtempSync(`${tmpdir()}/presenter-companion-e2e-`);
// a speech model no page holds is let go after 2 s unused, not 15 minutes
const env = {
  ...process.env,
  PRESENTER_TEST: "1",
  PRESENTER_COMPANION_PORT: String(PORT),
  PRESENTER_COMPANION_USER_DATA: profile,
  PRESENTER_LISTEN_IDLE_MS: "2000",
};
delete env.ELECTRON_RUN_AS_NODE; // set in shells started from VS Code; it turns Electron into plain Node
const packaged = process.env.E2E_COMPANION_APP;
const executable = packaged
  ? `${packaged}/Contents/MacOS/Presenter Companion`
  : (await import("electron")).default;
const args = packaged ? [] : [`${root}apps/companion`];
const status = (origin = "app://presenter") =>
  fetch(`http://127.0.0.1:${PORT}/status`, { headers: { Origin: origin } });
/** Its status, or null when nothing answers. */
async function answer() {
  try {
    return await (await status()).json();
  } catch {
    return null;
  }
}
let app;
/** Waits (up to 10 s) till `test` holds. */
async function until(test, what) {
  for (
    const end = Date.now() + 10_000;
    Date.now() < end;
    await new Promise((r) => setTimeout(r, 100))
  )
    if (await test()) return;
  throw new Error(`timed out waiting for ${what}`);
}

const ok = await run(packaged ? "packaged companion e2e" : "companion e2e", [
  [
    "presenter.local (the remote, phase 4): asked for by name, it answers with this computer's address; nothing for another name",
    async () => {
      const { createMdns, questions } = await import("../../apps/companion/mdns.js");
      const dgram = await import("node:dgram");
      // its own port and this computer only: never the real network's mDNS
      const mdnsPort = 45353;
      const mdns = createMdns({
        address: () => "192.168.1.23",
        port: mdnsPort,
        group: "224.0.0.251",
      });
      await mdns.start();
      const ask = (name) =>
        new Promise((resolve) => {
          const q = Buffer.concat([
            Buffer.from([0x12, 0x34, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]),
            ...name.split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])),
            Buffer.from([0, 0, 1, 0, 1]),
          ]);
          const s = dgram.createSocket("udp4");
          const t = setTimeout(() => (s.close(), resolve(null)), 1500);
          s.on("message", (m) => (clearTimeout(t), s.close(), resolve(m)));
          s.send(q, mdnsPort, "127.0.0.1");
        });
      try {
        const reply = await ask("presenter.local");
        expect(reply, "an answer for presenter.local");
        expectEqual(reply.readUInt16BE(0), 0x1234, "to the question asked");
        expectEqual(
          [...reply.subarray(reply.length - 4)].join("."),
          "192.168.1.23",
          "this computer's address",
        );
        expectEqual(questions(reply), null, "an answer, not a question");
        expectEqual(await ask("other.local"), null, "nothing for another name");
      } finally {
        mdns.stop();
      }
    },
  ],

  [
    'the companion of before 0.5 (the desktop app, "Presenter") holding its port: stopped, and the port taken',
    async () => {
      // a stand-in for it: answers as it did, and holds the port
      const old = spawn(
        process.execPath,
        [
          "-e",
          `require("node:http").createServer((q, s) => s.end(JSON.stringify({ app: "Presenter", version: "0.4.1" }))).listen(${PORT}, "127.0.0.1")`,
        ],
        {
          stdio: "ignore",
        },
      );
      await until(async () => (await answer()) !== null, "the stand-in listening");
      const exited = new Promise((r) => old.on("exit", r));
      app = await _electron.launch({ executablePath: executable, args, env });
      await Promise.race([
        exited,
        new Promise((_, no) =>
          setTimeout(() => no(new Error("the old companion is still running")), 20_000),
        ),
      ]);
      await until(
        async () => (await answer())?.app === "Presenter Companion",
        "the companion answering on its port",
      );
    },
  ],

  [
    "runs without a window, answering as itself, in a process of its own",
    async () => {
      const answer = await (await status()).json();
      expectEqual(
        [answer.app, answer.version > "", typeof answer.pid],
        ["Presenter Companion", true, "number"],
        "its status",
      );
      expect(answer.pid !== process.pid, "its own process");
      expectEqual(
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
        0,
        "no window",
      );
    },
  ],

  [
    "answers this app's pages, and no other site's, nor a page that doesn't say",
    async () => {
      expectEqual((await status("https://example.com")).status, 403, "another site's page");
      expectEqual((await fetch(`http://127.0.0.1:${PORT}/status`)).status, 403, "no page at all");
    },
  ],

  [
    "listens natively (0.16): the 1B reads a reference said, Nemotron streams it, each model downloaded from the site the first time and checked",
    async () => {
      const { listening } = await (await status()).json();
      expect(
        [
          "omni-300m",
          "omni-1b",
          "nemotron-en-1120",
          "nemotron-en",
          "nemotron-en-160",
          "nemotron-en-80",
          "fastconformer-480",
          "parakeet-eou-120m",
        ].every((m) => listening?.models.includes(m)) &&
          Array.isArray(listening.downloaded) &&
          listening.memoryGB > 1 &&
          listening.cpus >= 1,
        `what it says: ${JSON.stringify(listening)}`,
      );
      if (!listening.native)
        return console.log("      (no native build of ONNX Runtime here: skipped)");
      // the site, its models (tools/listen-files.mjs all)
      const site = createServer((req, res) =>
        createReadStream(
          join(root, ".cache/listen", decodeURIComponent(new URL(req.url, "http://x").pathname)),
        )
          .on("error", () => res.writeHead(404).end())
          .pipe(res),
      );
      await new Promise((r) => site.listen(0, "127.0.0.1", r));
      const base = `http://127.0.0.1:${site.address().port}/`;
      // a reference said (macOS's say), with the pause around it a page cuts pieces at
      const dir = mkdtempSync(join(tmpdir(), "presenter-said-"));
      execFileSync("say", [
        "-o",
        join(dir, "said.aiff"),
        "Turn with me to John chapter three verse sixteen.",
      ]);
      execFileSync("afconvert", [
        "-f",
        "WAVE",
        "-d",
        "LEI16@16000",
        "-c",
        "1",
        join(dir, "said.aiff"),
        join(dir, "said.wav"),
      ]);
      const wav = readFileSync(join(dir, "said.wav"));
      const at = wav.indexOf("data") + 8;
      const sound = new Float32Array([
        ...Array(8000).fill(0),
        ...Array.from(
          { length: (wav.length - at) / 2 },
          (_, i) => wav.readInt16LE(at + i * 2) / 32768,
        ),
        ...Array(24000).fill(0),
      ]);
      // as a page asks it, on its WebSocket: a command, the sound as the binary message after
      let progress = 0;
      async function page() {
        const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, {
          headers: { Origin: "app://presenter" },
        });
        await new Promise(
          (resolve, reject) => (
            (ws.onopen = resolve), (ws.onerror = () => reject(new Error("no WebSocket")))
          ),
        );
        const waiting = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.event === "listen-progress") progress++;
          else waiting.get(m.id)?.(m);
        };
        let next = 0;
        const ask = (m, bytes) =>
          new Promise((resolve, reject) => {
            const id = ++next;
            waiting.set(id, (r) => (r.ok ? resolve(r.result) : reject(new Error(r.error))));
            ws.send(JSON.stringify({ ...m, id }));
            if (bytes) ws.send(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
          });
        return { ws, ask };
      }
      const { ws, ask } = await page();
      try {
        // a file that isn't the catalog's is refused
        const bad = createServer((_, res) => res.end("not a model")).listen(0, "127.0.0.1");
        await new Promise((r) => bad.once("listening", r));
        const refused = await ask({
          cmd: "listen-load",
          model: "nemotron-en",
          base: `http://127.0.0.1:${bad.address().port}/`,
        }).catch((e) => e.message);
        bad.close();
        expect(/checksum|downloaded/.test(String(refused)), `a wrong file refused: ${refused}`);

        await ask({ cmd: "listen-load", model: "omni-1b", base });
        expect(progress > 0, "its download's progress told");
        const read = await ask({ cmd: "listen-read", model: "omni-1b" }, sound);
        expect(
          /john/i.test(read.text) && /sixteen|16/i.test(read.text),
          `the 1B heard: ${read.text}`,
        );
        expect(
          read.words.every(
            (w, i) => w.end > w.start && (i === 0 || w.start >= read.words[i - 1].end),
          ),
          "word by word, in order",
        );

        await ask({ cmd: "listen-load", model: "nemotron-en", base });
        const heard = [];
        for (let i = 0; i < sound.length; i += 1600)
          heard.push(
            ...(
              await ask({ cmd: "listen-stream", model: "nemotron-en" }, sound.subarray(i, i + 1600))
            ).heard,
          );
        const said = heard
          .filter((h) => h.final)
          .map((h) => h.text)
          .join(" ");
        expect(
          /john/i.test(said) && /sixteen|16/i.test(said),
          `Nemotron heard: ${said} (as it went: ${heard.length} changes)`,
        );
        expect(
          (await ask({ cmd: "listen-time", model: "nemotron-en", seconds: 3 })).took < 3,
          "it keeps up",
        );
        // its 80 ms version (0.20), the soonest: streams it too
        await ask({ cmd: "listen-load", model: "nemotron-en-80", base });
        const soon = [];
        for (let i = 0; i < sound.length; i += 1600)
          soon.push(
            ...(
              await ask(
                { cmd: "listen-stream", model: "nemotron-en-80" },
                sound.subarray(i, i + 1600),
              )
            ).heard,
          );
        const saidSoon = soon
          .filter((h) => h.final)
          .map((h) => h.text)
          .join(" ");
        expect(
          /john/i.test(saidSoon) && /sixteen|16/i.test(saidSoon),
          `Nemotron, 80 ms, heard: ${saidSoon}`,
        );
        // the light ones (0.21): FastConformer (80 mel bins) and Parakeet (its end of speech starts it over) stream it too
        for (const light of ["fastconformer-480", "parakeet-eou-120m"]) {
          await ask({ cmd: "listen-load", model: light, base });
          const got = [];
          for (let i = 0; i < sound.length; i += 1600)
            got.push(
              ...(await ask({ cmd: "listen-stream", model: light }, sound.subarray(i, i + 1600)))
                .heard,
            );
          const text = got
            .filter((h) => h.final)
            .map((h) => h.text)
            .join(" ");
          expect(
            /john/i.test(text) && /sixteen|16/i.test(text) && !/</.test(text),
            `${light} heard: ${text}`,
          );
        }
        // what it has downloaded, said (0.20): the page marks those
        const kept = (await (await status()).json()).listening.downloaded;
        expect(
          ["omni-1b", "nemotron-en", "nemotron-en-80"].every((m) => kept.includes(m)) &&
            !kept.includes("nemotron-en-160"),
          `downloaded: ${kept}`,
        );
        // a quiet room: held by the page, the models stay loaded past the idle time
        await new Promise((r) => setTimeout(r, 3500));
        expect(
          /john/i.test((await ask({ cmd: "listen-read", model: "omni-1b" }, sound)).text),
          "still loaded, the page holding it",
        );
        // a model not of its catalog (Whisper, retired in 0.15)
        expect(
          /isn't a speech model/.test(
            await ask({ cmd: "listen-load", model: "whisper-base", base }).catch((e) => e.message),
          ),
          "a model it doesn't have",
        );
        // the page gone: let go once unused a while
        ws.close();
        await new Promise((r) => setTimeout(r, 3500));
        const other = await page();
        const gone = await other
          .ask({ cmd: "listen-read", model: "omni-1b" }, sound)
          .catch((e) => e.message);
        other.ws.close();
        expect(
          /isn't loaded/.test(String(gone)),
          `let go after its page went: ${JSON.stringify(gone)}`,
        );
      } finally {
        ws.close();
        site.close();
        rmSync(dir, { recursive: true, force: true });
      }
    },
  ],

  [
    "one at a time: a second copy started (a link, a login) leaves it to the first",
    async () => {
      const second = spawn(executable, args, { env, stdio: "ignore" });
      const code = await Promise.race([
        new Promise((r) => second.on("exit", r)),
        new Promise((r) => setTimeout(() => r("still running"), 15_000)),
      ]);
      if (code === "still running") second.kill();
      expectEqual(code, 0, "the second copy's exit");
      expectEqual(
        (await (await status()).json()).app,
        "Presenter Companion",
        "the first still answers",
      );
    },
  ],
]);

await app?.close();
rmSync(profile, { recursive: true, force: true });
if (packaged) unregisterBuilds();
process.exit(ok ? 0 : 1);
