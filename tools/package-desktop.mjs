// Builds the installable desktop app, for this computer or for the targets named:
//
//   node tools/package-desktop.mjs                          this computer's (npm run release)
//   node tools/package-desktop.mjs darwin-arm64 darwin-x64 win32-x64   (npm run release:all)
//   node tools/package-desktop.mjs darwin-x64              an Intel Mac's (it runs under Rosetta here, to test)
//
// A Mac build is release/Presenter-<platform>-<arch>/Presenter.app and
// release/Presenter-<version>-<arch>.dmg; a Windows build is the folder
// release/Presenter-win32-x64 (Presenter.exe inside) and
// release/Presenter-<version>-win32-x64.zip. Windows builds are made on a Mac
// and not signed: Windows SmartScreen warns before the first start
// ("More info", then "Run anyway").
//
// The app is signed ad hoc (arm64 Macs run only signed code), not with a
// developer ID, so another Mac will warn before opening a downloaded copy:
// right-click → Open, once.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { packager } from "@electron/packager";
import { root } from "./e2e/lib.mjs";

const pkg = JSON.parse(readFileSync(`${root}apps/desktop/package.json`, "utf8"));
const electron = JSON.parse(readFileSync(`${root}node_modules/electron/package.json`, "utf8")).version;
const stage = `${root}release/stage`;
const out = `${root}release`;

const targets = process.argv.slice(2).length ? process.argv.slice(2) : [`${process.platform}-${process.arch}`];
for (const t of targets) if (!/^(darwin|win32|linux)-(arm64|x64)$/.test(t)) throw new Error(`not a target: ${t} (e.g. darwin-arm64, darwin-x64, win32-x64)`);

execFileSync("npm", ["run", "build", "-w", "@ewport/web"], { cwd: root, stdio: "inherit" });
// a Mac's capture helper (apps/desktop/native/capture-window.swift), for Apple-chip and Intel Macs at once
if (targets.some((t) => t.startsWith("darwin"))) execFileSync(`${root}tools/build-capture.sh`, { stdio: "inherit" });

// What goes into the app: the main process and the web build, nothing else.
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const file of ["main.js", "preload.cjs", "remote.js", "remote.html", "companion.js", "powerpoint.js", "editing.js", "capture.js", "capture.html", "capture-preload.cjs"])
  cpSync(`${root}apps/desktop/${file}`, `${stage}/${file}`);
// shared with the web version (apps/desktop/screens.ts is a link to it)
cpSync(`${root}packages/core/src/screens.ts`, `${stage}/screens.ts`);
cpSync(`${root}apps/web/dist`, `${stage}/web`, { recursive: true });
writeFileSync(`${stage}/package.json`, JSON.stringify({ name: "presenter", productName: "Presenter", version: pkg.version, main: "main.js", type: "module" }, null, 2));

for (const target of targets) {
  const [platform, arch] = target.split("-");
  const [appDir] = await packager({
    dir: stage,
    out,
    name: "Presenter",
    appBundleId: "io.github.japhethlg.presenter",
    appVersion: pkg.version,
    electronVersion: electron,
    platform,
    arch,
    asar: true,
    overwrite: true,
    prune: false,
    // Presenter.exe's details (Windows reads them from the file)
    win32metadata: { CompanyName: "Presenter", ProductName: "Presenter", FileDescription: "Presenter" },
    // presenter:// links, which the website uses to start it (a Mac reads them from Info.plist; Windows's are registered when it runs)
    protocols: [{ name: "Presenter", schemes: ["presenter"] }],
    // in Contents/Resources, outside the asar: it runs as a program of its own (capture.js)
    extraResource: platform === "darwin" ? [`${root}apps/desktop/bin/capture-window`] : [],
  });

  if (platform === "darwin") {
    const app = `${appDir}/Presenter.app`;
    execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
    // the disk image holds the app and a shortcut to Applications, to drag it onto
    const dmg = `${out}/Presenter-${pkg.version}-${arch}.dmg`;
    const folder = `${out}/dmg`;
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder);
    execFileSync("ditto", [app, `${folder}/Presenter.app`]);
    symlinkSync("/Applications", `${folder}/Applications`);
    rmSync(dmg, { force: true });
    execFileSync("hdiutil", ["create", "-volname", "Presenter", "-srcfolder", folder, "-ov", "-format", "UDZO", dmg], { stdio: "inherit" });
    rmSync(folder, { recursive: true, force: true });
    console.log(`built ${app}\nand   ${dmg}`);
  } else {
    // one zip of the folder, to unpack anywhere and run Presenter.exe from
    const zip = `${out}/Presenter-${pkg.version}-${target}.zip`;
    rmSync(zip, { force: true });
    execFileSync("ditto", ["-c", "-k", "--keepParent", appDir, zip]);
    console.log(`built ${appDir}\nand   ${zip}`);
  }
}
rmSync(stage, { recursive: true, force: true });
