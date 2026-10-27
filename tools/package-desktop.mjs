// Builds the installable desktop app: release/Presenter-<platform>-<arch>/Presenter.app
// and, on macOS, release/Presenter-<version>-<arch>.dmg.
//
//   node tools/package-desktop.mjs          (npm run release builds, packages and tests it)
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

execFileSync("npm", ["run", "build", "-w", "@ewport/web"], { cwd: root, stdio: "inherit" });

// What goes into the app: the main process and the web build, nothing else.
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const file of ["main.js", "preload.cjs", "remote.js", "remote.html"]) cpSync(`${root}apps/desktop/${file}`, `${stage}/${file}`);
// shared with the web version (apps/desktop/screens.ts is a link to it)
cpSync(`${root}packages/core/src/screens.ts`, `${stage}/screens.ts`);
cpSync(`${root}apps/web/dist`, `${stage}/web`, { recursive: true });
writeFileSync(`${stage}/package.json`, JSON.stringify({ name: "presenter", productName: "Presenter", version: pkg.version, main: "main.js", type: "module" }, null, 2));

const [appDir] = await packager({
  dir: stage,
  out,
  name: "Presenter",
  appBundleId: "io.github.japhethlg.presenter",
  appVersion: pkg.version,
  electronVersion: electron,
  platform: process.platform,
  arch: process.arch,
  asar: true,
  overwrite: true,
  prune: false,
});
rmSync(stage, { recursive: true, force: true });

if (process.platform === "darwin") {
  const app = `${appDir}/Presenter.app`;
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
  // the disk image holds the app and a shortcut to Applications, to drag it onto
  const dmg = `${out}/Presenter-${pkg.version}-${process.arch}.dmg`;
  const folder = `${out}/dmg`;
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  execFileSync("ditto", [app, `${folder}/Presenter.app`]);
  symlinkSync("/Applications", `${folder}/Applications`);
  rmSync(dmg, { force: true });
  execFileSync("hdiutil", ["create", "-volname", "Presenter", "-srcfolder", folder, "-ov", "-format", "UDZO", dmg], { stdio: "inherit" });
  rmSync(folder, { recursive: true, force: true });
  console.log(`built ${app}\nand   ${dmg}`);
} else console.log(`built ${appDir}`);
