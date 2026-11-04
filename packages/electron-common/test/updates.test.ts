import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Latest, ReadyUpdate } from "../src/updates.ts";
import {
  appLocation,
  createUpdater,
  updateFor,
  updateSettled,
  updatingMarker,
} from "../src/updates.ts";

/** The tests' temporary folders, under one removed at the end. */
const temp = mkdtempSync(join(tmpdir(), "presenter-updates-test-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));
const tempDir = (name: string) => mkdtempSync(join(temp, `${name}-`));

const latest: Latest = {
  version: "0.8.0",
  mac: "PresenterCompanion-0.8.0-arm64.dmg",
  macIntel: "PresenterCompanion-0.8.0-x64.dmg",
  windows: "PresenterCompanion-0.8.0-win32-x64.zip",
  desktop: {
    mac: "Presenter-0.8.0-arm64.dmg",
    macIntel: "Presenter-0.8.0-x64.dmg",
    windows: "Presenter-0.8.0-win32-x64.zip",
  },
  files: {
    "PresenterCompanion-0.8.0-arm64.dmg": { sha256: "a".repeat(64), size: 10 },
    "PresenterCompanion-0.8.0-win32-x64.zip": { sha256: "b".repeat(64), size: 20 },
    "Presenter-0.8.0-x64.dmg": { sha256: "c".repeat(64), size: 30 },
  },
};

describe("updates", () => {
  it("finds this app's file for this computer, with what to check it against", () => {
    expect(updateFor(latest, "companion", "darwin", "arm64")).toEqual({
      version: "0.8.0",
      file: "PresenterCompanion-0.8.0-arm64.dmg",
      sha256: "a".repeat(64),
      size: 10,
    });
    expect(updateFor(latest, "companion", "win32", "x64")?.file).toBe(
      "PresenterCompanion-0.8.0-win32-x64.zip",
    );
    expect(updateFor(latest, "desktop", "darwin", "x64")?.file).toBe("Presenter-0.8.0-x64.dmg");
  });

  it("none without a file for it, or without its SHA-256 (a site of before 0.8), or for a computer it isn't built for", () => {
    expect(updateFor(latest, "desktop", "darwin", "arm64")).toBe(null);
    expect(updateFor({ ...latest, files: undefined }, "companion", "darwin", "arm64")).toBe(null);
    expect(updateFor(latest, "companion", "win32", "arm64")).toBe(null);
    expect(updateFor(latest, "companion", "linux", "x64")).toBe(null);
    expect(updateFor(null, "companion")).toBe(null);
  });

  it("the app's own copy: a Mac's .app, else its program's folder", () => {
    expect(
      appLocation(
        "/Applications/Presenter Companion.app/Contents/MacOS/Presenter Companion",
        "darwin",
      ),
    ).toBe("/Applications/Presenter Companion.app");
    expect(
      appLocation(
        "/Users/me/AppData/Local/Programs/Presenter Companion/Presenter Companion.exe",
        "win32",
      ),
    ).toBe("/Users/me/AppData/Local/Programs/Presenter Companion");
  });

  it("waits while an update is put in place (its marker), and not on a stale one", async () => {
    const app = join(tempDir("updates-test"), "Presenter Companion");
    await updateSettled(app, 50); // none: at once
    writeFileSync(updatingMarker(app), "");
    const started = Date.now();
    await updateSettled(app, 400);
    expect(Date.now() - started).toBeGreaterThanOrEqual(350); // it waited, the marker still there
    const old = (Date.now() - 5 * 60_000) / 1000;
    utimesSync(updatingMarker(app), old, old);
    await updateSettled(app, 2000);
    expect(existsSync(updatingMarker(app))).toBe(false); // stale: removed, not waited on
  });

  describe("checking", () => {
    /** A website of the test's own: its files (name → contents), and whether it answers at all. */
    async function site(files: Record<string, string | Buffer>) {
      const server = createServer((req, res) => {
        const body = files[decodeURIComponent(req.url!.slice(1))];
        res.writeHead(body === undefined ? 404 : 200).end(body);
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
        close: () => new Promise((r) => server.close(r)),
      };
    }
    /** latest.json naming `file` for the companion on any Mac and Windows, as the site's has it. */
    const latestOf = (version: string, file: string, bytes: Buffer) =>
      JSON.stringify({
        version,
        mac: file,
        macIntel: file,
        windows: file,
        files: {
          [file]: { sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length },
        },
      });
    const installed = () => {
      const location = join(tempDir("updates-check"), "Test.app");
      mkdirSync(location);
      return location;
    };
    const onceReady = () => {
      let ready!: (u: ReadyUpdate) => void;
      const staged = new Promise<ReadyUpdate>((r) => {
        ready = r;
      });
      return { onReady: (u: ReadyUpdate) => !u.manual && ready(u), staged };
    };

    it("says it's the newest, with the site's version", async () => {
      const s = await site({ "latest.json": latestOf("0.18.1", "x.dmg", Buffer.from("x")) });
      try {
        const u = createUpdater({
          which: "companion",
          version: "0.18.1",
          location: installed(),
          url: s.url,
        });
        expect(await u.check()).toEqual({ state: "current", current: "0.18.1", latest: "0.18.1" });
        expect(
          await createUpdater({
            which: "companion",
            version: "0.19.0",
            location: installed(),
            url: s.url,
          }).check(),
        ).toEqual({ state: "current", current: "0.19.0", latest: "0.18.1" });
      } finally {
        await s.close();
      }
    });

    it("says why it couldn't look: the website not there, or not saying", async () => {
      const s = await site({ "latest.json": "<html>not json</html>" });
      const u = createUpdater({
        which: "companion",
        version: "0.18.1",
        location: installed(),
        url: s.url,
      });
      expect(await u.check()).toEqual({
        state: "error",
        current: "0.18.1",
        message: "Couldn't reach the website (it didn't say which version is newest).",
      });
      await s.close();
      const gone = await u.check();
      expect(gone.state).toBe("error");
      expect(gone.message).toMatch(/^Couldn't reach the website \(/);
    });

    it("a newer one: answers 'downloading' at once (the same if asked again meanwhile), and a file not as the site says isn't staged", async () => {
      const s = await site({
        "latest.json": latestOf("0.19.0", "x.dmg", Buffer.from("the real one")),
        "x.dmg": "another",
      });
      try {
        const logged: string[] = [];
        const u = createUpdater({
          which: "companion",
          version: "0.18.1",
          location: installed(),
          url: s.url,
          log: (m) => logged.push(m),
        });
        const first = u.check();
        expect(u.check()).toBe(first);
        expect(await first).toEqual({ state: "downloading", current: "0.18.1", version: "0.19.0" });
        for (let i = 0; i < 100 && !logged.some((m) => m.startsWith("update:")); i++)
          await new Promise((r) => setTimeout(r, 20));
        expect(logged.at(-1)).toMatch(
          /^update: 0\.19\.0 couldn't be downloaded: x\.dmg: not the file the site describes/,
        );
        expect(u.ready).toBe(null);
      } finally {
        await s.close();
      }
    });

    it.runIf(process.platform === "darwin")(
      "staged: 'ready' when asked again, and still ready (to restart into) when the website can't be reached later",
      async () => {
        // the newer app, in a disk image as the site's are
        const folder = tempDir("updates-dmg");
        mkdirSync(join(folder, "Test.app", "Contents"), { recursive: true });
        writeFileSync(join(folder, "Test.app", "Contents", "Info.plist"), "newer");
        const dmg = join(tempDir("updates-dmg"), "x.dmg");
        execFileSync("hdiutil", [
          "create",
          "-quiet",
          "-volname",
          "Test",
          "-srcfolder",
          folder,
          "-format",
          "UDZO",
          dmg,
        ]);
        const bytes = readFileSync(dmg);
        const s = await site({ "latest.json": latestOf("0.19.0", "x.dmg", bytes), "x.dmg": bytes });
        const location = installed();
        const { onReady, staged } = onceReady();
        const u = createUpdater({
          which: "companion",
          version: "0.18.1",
          location,
          url: s.url,
          onReady,
        });
        expect((await u.check()).state).toBe("downloading");
        expect(await staged).toEqual({ version: "0.19.0" });
        expect(
          readFileSync(join(location, "..", ".Test-update.app", "Contents", "Info.plist"), "utf8"),
        ).toBe("newer");
        // the disk image was opened on a folder in the temp folder, removed after
        expect(existsSync(join(tmpdir(), `presenter-update-${process.pid}`))).toBe(false);
        expect(await u.check()).toEqual({ state: "ready", current: "0.18.1", version: "0.19.0" });
        await s.close();
        expect((await u.check()).state).toBe("error");
        expect(u.ready).toEqual({ version: "0.19.0" });
      },
      30_000,
    );
  });
});
