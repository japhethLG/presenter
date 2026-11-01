import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appLocation, updateFor, updateSettled, updatingMarker } from "./updates.js";

const latest = {
  version: "0.8.0",
  mac: "PresenterCompanion-0.8.0-arm64.dmg",
  macIntel: "PresenterCompanion-0.8.0-x64.dmg",
  windows: "PresenterCompanion-0.8.0-win32-x64.zip",
  desktop: { mac: "Presenter-0.8.0-arm64.dmg", macIntel: "Presenter-0.8.0-x64.dmg", windows: "Presenter-0.8.0-win32-x64.zip" },
  files: {
    "PresenterCompanion-0.8.0-arm64.dmg": { sha256: "a".repeat(64), size: 10 },
    "PresenterCompanion-0.8.0-win32-x64.zip": { sha256: "b".repeat(64), size: 20 },
    "Presenter-0.8.0-x64.dmg": { sha256: "c".repeat(64), size: 30 },
  },
};

describe("updates", () => {
  it("finds this app's file for this computer, with what to check it against", () => {
    expect(updateFor(latest, "companion", "darwin", "arm64")).toEqual({ version: "0.8.0", file: "PresenterCompanion-0.8.0-arm64.dmg", sha256: "a".repeat(64), size: 10 });
    expect(updateFor(latest, "companion", "win32", "x64")?.file).toBe("PresenterCompanion-0.8.0-win32-x64.zip");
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
    expect(appLocation("/Applications/Presenter Companion.app/Contents/MacOS/Presenter Companion", "darwin")).toBe("/Applications/Presenter Companion.app");
    expect(appLocation("/Users/me/AppData/Local/Programs/Presenter Companion/Presenter Companion.exe", "win32")).toBe("/Users/me/AppData/Local/Programs/Presenter Companion");
  });

  it("waits while an update is put in place (its marker), and not on a stale one", async () => {
    const app = join(mkdtempSync(join(tmpdir(), "updates-test-")), "Presenter Companion");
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
});
