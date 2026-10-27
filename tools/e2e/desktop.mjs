// End-to-end test of the Electron app: hidden windows, muted (PRESENTER_TEST=1),
// in a throwaway profile.
//
//   npm run build && node tools/e2e/desktop.mjs                    the app from the repository
//   E2E_APP=release/…/Presenter.app node tools/e2e/desktop.mjs     a packaged app (npm run release)
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { _electron } from "playwright-core";
import { expect, expectEqual, out, outputState, ref, root, run, watchErrors } from "./lib.mjs";

const profile = mkdtempSync(`${tmpdir()}/presenter-e2e-`);
const env = { ...process.env, PRESENTER_TEST: "1", PRESENTER_USER_DATA: profile };
const packagedApp = process.env.E2E_APP;
const launch = packagedApp
  ? { executablePath: `${packagedApp}/Contents/MacOS/Presenter`, args: [], env }
  : { args: [`${root}apps/desktop`], env };
delete env.ELECTRON_RUN_AS_NODE; // set in shells started from VS Code; it turns Electron into plain Node
const errors = [];
let app, main, output;

const ok = await run(packagedApp ? "packaged app e2e" : "desktop e2e", [
  ["starts and serves the app from app://", async () => {
    app = await _electron.launch(launch);
    main = await app.firstWindow();
    watchErrors(main, errors);
    await main.locator(".toolbar").waitFor();
    expectEqual(main.url(), "app://presenter/index.html", "main window URL");
  }],

  ["imports, then shows a song in the output window", async () => {
    // A fresh profile for each run: clear what a previous run stored.
    await main.evaluate(async () => {
      localStorage.clear();
      await new Promise((r) => { const q = indexedDB.deleteDatabase("presenter"); q.onsuccess = q.onerror = q.onblocked = r; });
    });
    await main.reload();
    await main.setInputFiles('input[aria-label="Import files"]', [ref.pkg, ref.bibles[0]]);
    await main.getByText("KJV.ewb:").waitFor({ timeout: 90_000 });
    await main.getByPlaceholder("Search titles and lyrics").fill("amazing grace");
    await main.locator(".list tbody tr").first().dblclick();

    [output] = await Promise.all([app.waitForEvent("window"), main.getByRole("button", { name: "Open output" }).click()]);
    watchErrors(output, errors);
    await output.waitForLoadState();
    expectEqual(output.url(), "app://presenter/output.html", "output window URL");
    await main.getByRole("button", { name: "Go live ⏎" }).click();
    await output.getByText("Amazing grace how sweet the sound").waitFor();
    await main.locator("body").press("ArrowRight");
    await output.getByText("T'was grace that taught").waitFor();
    expectEqual((await outputState(output)).textOnTop, true, "the text is visible, not covered by the background");
    await output.screenshot({ path: `${out}/desktop-output.png` });
  }],

  ["places the output window", async () => {
    const info = await app.evaluate(({ BrowserWindow, screen }) => ({
      displays: screen.getAllDisplays().length,
      output: BrowserWindow.getAllWindows().find((w) => w.getTitle() === "Output")?.getBounds(),
    }));
    expect(info.output, "an Output window exists");
    // With one display it is a 960×540 window; with two it covers the second (full screen outside tests).
    if (info.displays === 1) expectEqual([info.output.width, info.output.height], [960, 540], "output size on one display");
    console.log(`      ${info.displays} display(s); output at ${JSON.stringify(info.output)}`);
  }],

  ["Black works through the desktop shell too", async () => {
    await main.locator("body").press("b");
    await output.waitForFunction(() => !document.querySelector(".stage .layer, .stage .text-box"));
    await main.locator("body").press("b");
    await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();
    expect((await outputState(output)).text.startsWith("T'was grace"), "the same slide is back after Black");
  }],

  ["no page errors", async () => expectEqual(errors, [], "page errors")],
]);

await app?.close();
rmSync(profile, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
