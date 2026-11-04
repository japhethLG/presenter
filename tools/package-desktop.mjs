// Builds the installable apps, Presenter Companion and the desktop app (which
// carries the companion, to install it), for this computer or for the targets
// named:
//
//   node tools/package-desktop.mjs                          this computer's (npm run release)
//   node tools/package-desktop.mjs darwin-arm64 darwin-x64 win32-x64   (npm run release:all)
//   node tools/package-desktop.mjs darwin-x64              an Intel Mac's (it runs under Rosetta here, to test)
//
// A Mac build is release/<app>-<platform>-<arch>/<app>.app and a disk image;
// a Windows build is the folder release/<app>-win32-x64 and a zip of it:
//
//   release/PresenterCompanion-<version>-<arm64|x64>.dmg, -win32-x64.zip   the companion, for the website
//   release/Presenter-<version>-<arm64|x64>.dmg, -win32-x64.zip            the desktop app
//
// The desktop app carries the companion as an archive, with its version
// (apps/desktop/companion-install.js), never as an app inside its own: the
// system would take that one for the companion.
//
// Windows builds are made on a Mac and not signed: Windows SmartScreen warns
// before the first start ("More info", then "Run anyway"). Mac apps are signed
// ad hoc (arm64 Macs run only signed code), not with a developer ID, so
// another Mac will warn before opening a downloaded copy: right-click → Open,
// once.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { packager } from "@electron/packager";
import { root, unregisterBuilds } from "./e2e/lib.mjs";

const version = JSON.parse(readFileSync(`${root}apps/desktop/package.json`, "utf8")).version;
const companionVersion = JSON.parse(
  readFileSync(`${root}apps/companion/package.json`, "utf8"),
).version;
if (companionVersion !== version)
  throw new Error(
    `the desktop app is ${version} and the companion ${companionVersion}: they are released together`,
  );
const electron = JSON.parse(
  readFileSync(`${root}node_modules/electron/package.json`, "utf8"),
).version;
const out = `${root}release`;
// the apps themselves, and what goes into them, apart: in a folder Spotlight skips (".noindex"), or macOS would
// register each build found there again, and a presenter-companion:// link could start one (lib.mjs unregisterBuilds)
const build = `${out}/apps.noindex`;

const targets = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [`${process.platform}-${process.arch}`];
for (const t of targets)
  if (!/^(darwin|win32|linux)-(arm64|x64)$/.test(t))
    throw new Error(`not a target: ${t} (e.g. darwin-arm64, darwin-x64, win32-x64)`);

execFileSync("npm", ["run", "build", "-w", "@ewport/web"], { cwd: root, stdio: "inherit" });
// a Mac's capture helper (apps/companion/native/capture-window/), for Apple-chip and Intel Macs at once
if (targets.some((t) => t.startsWith("darwin")))
  execFileSync(`${root}tools/build-capture.sh`, { stdio: "inherit" });

/** A folder with an app's files: its main process, and a package.json naming it. */
function stage(name, files, extra = () => {}) {
  const dir = `${build}/stage-${name}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [from, to] of files)
    cpSync(from, `${dir}/${to}`, { recursive: true, dereference: true });
  extra(dir);
  return dir;
}
const companionStage = stage(
  "companion",
  [
    ...[
      "main.js",
      "companion.js",
      "powerpoint.js",
      "editing.js",
      "windows.js",
      "capture.js",
      "capture.html",
      "capture-preload.cjs",
      "housekeeping.js",
      "updates.js",
      "listen.js",
      "listen-worker.js",
      // the remote on the local network (0.26), and presenter.local
      "remote.js",
      "mdns.js",
      "icon.png",
    ].map((f) => [`${root}apps/companion/${f}`, f]),
    // listening for verses natively: the speech models it runs, and the page's code that reads them (Electron's Node runs TypeScript as it is)
    [`${root}apps/web/listen.json`, "listen.json"],
    ...["speech.ts", "transducer.ts"].map((f) => [
      `${root}apps/web/src/listen/${f}`,
      `listen-src/${f}`,
    ]),
  ],
  (dir) =>
    writeFileSync(
      `${dir}/package.json`,
      JSON.stringify(
        {
          name: "presenter-companion",
          productName: "Presenter Companion",
          version,
          main: "main.js",
          type: "module",
        },
        null,
        2,
      ),
    ),
);
const desktopStage = stage(
  "desktop",
  [
    ...["main.js", "preload.cjs", "companion-install.js", "housekeeping.js", "updates.js"].map(
      (f) => [`${root}apps/desktop/${f}`, f],
    ),
    // shared with the web version (apps/desktop/screens.ts is a link to it)
    [`${root}packages/core/src/screens.ts`, "screens.ts"],
    [`${root}apps/web/dist`, "web"],
  ],
  (dir) =>
    writeFileSync(
      `${dir}/package.json`,
      JSON.stringify(
        { name: "presenter", productName: "Presenter", version, main: "main.js", type: "module" },
        null,
        2,
      ),
    ),
);

/** A zip for Windows: the files alone, without a Mac's resource forks and attributes (they come out as "._" files). */
const PLAIN = ["--norsrc", "--noextattr", "--noqtn"];

/**
 * What the Mac apps are signed with: the certificate "Presenter Developer" in this Mac's keychain when it has one
 * (self-signed, made once; its key kept in ~/.config/presenter-signing and the project's git-ignored signing/), else ad hoc. One certificate for every
 * build keeps what macOS lets an app do (record the screen, control PowerPoint and Word) from one version to the
 * next: macOS knows the app by its identifier and this certificate. Ad hoc, each build is a stranger to it.
 * PRESENTER_SIGN_IDENTITY names another (its SHA-1), or "-" for ad hoc.
 */
function signingIdentity() {
  if (process.env.PRESENTER_SIGN_IDENTITY) return process.env.PRESENTER_SIGN_IDENTITY;
  try {
    const found = execFileSync("security", ["find-identity", "-p", "codesigning"], {
      encoding: "utf8",
    });
    return /\b([0-9A-F]{40}) "Presenter Developer"/.exec(found)?.[1] ?? "-";
  } catch {
    return "-";
  }
}
const identity = process.platform === "darwin" ? signingIdentity() : "-";
if (process.platform === "darwin")
  console.log(
    identity === "-"
      ? "signing ad hoc (no Presenter Developer certificate here)"
      : `signing with Presenter Developer (${identity.slice(0, 8)}…)`,
  );

/** A Mac app signed (signingIdentity), and a disk image of it with a shortcut to Applications, to drag it onto. */
function signAndImage(app, name, dmg) {
  execFileSync("codesign", ["--force", "--deep", "--sign", identity, app], { stdio: "inherit" });
  const folder = `${build}/dmg`;
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  execFileSync("ditto", [app, `${folder}/${name}.app`]);
  symlinkSync("/Applications", `${folder}/Applications`);
  rmSync(dmg, { force: true });
  execFileSync(
    "hdiutil",
    ["create", "-volname", name, "-srcfolder", folder, "-ov", "-format", "UDZO", dmg],
    { stdio: "inherit" },
  );
  rmSync(folder, { recursive: true, force: true });
}

for (const target of targets) {
  const [platform, arch] = target.split("-");
  const common = {
    out: build,
    appVersion: version,
    electronVersion: electron,
    platform,
    arch,
    asar: true,
    overwrite: true,
    prune: false,
  };

  // ---- Presenter Companion: no window, no dock icon; started by its own link, presenter-companion://
  // with ONNX Runtime for Node for this platform alone (listen-worker.js; none for Intel Macs)
  rmSync(`${companionStage}/node_modules`, { recursive: true, force: true });
  const ort = `${root}node_modules/onnxruntime-node`;
  const binary = `bin/napi-v6/${platform}/${arch}`;
  cpSync(
    `${root}node_modules/onnxruntime-common`,
    `${companionStage}/node_modules/onnxruntime-common`,
    { recursive: true },
  );
  for (const part of ["package.json", "dist", ...(existsSync(`${ort}/${binary}`) ? [binary] : [])])
    cpSync(`${ort}/${part}`, `${companionStage}/node_modules/onnxruntime-node/${part}`, {
      recursive: true,
    });
  const [companionDir] = await packager({
    ...common,
    // its native libraries outside the archive, where the system can load them
    asar: { unpack: "**/node_modules/onnxruntime-node/bin/**" },
    dir: companionStage,
    name: "Presenter Companion",
    appBundleId: "io.github.japhethlg.presenter.companion",
    win32metadata: {
      CompanyName: "Presenter",
      ProductName: "Presenter Companion",
      FileDescription: "Presenter Companion",
    },
    protocols: [{ name: "Presenter Companion", schemes: ["presenter-companion"] }],
    extendInfo: { LSUIElement: true },
    // in its Resources, outside the asar, to be run: a Mac's capture helper (capture.js), Windows's PowerShell (windows.js)
    extraResource:
      platform === "darwin"
        ? [`${root}apps/companion/bin/capture-window`]
        : platform === "win32"
          ? [`${root}apps/companion/windows`]
          : [],
  });
  // what the desktop app carries: an archive of it, and its version
  const carry = `${build}/carry-${target}`;
  rmSync(carry, { recursive: true, force: true });
  mkdirSync(carry);
  writeFileSync(`${carry}/companion-version.txt`, version);
  if (platform === "darwin") {
    const app = `${companionDir}/Presenter Companion.app`;
    signAndImage(app, "Presenter Companion", `${out}/PresenterCompanion-${version}-${arch}.dmg`);
    execFileSync("ditto", ["-c", "-k", "--keepParent", app, `${carry}/Presenter Companion.zip`]);
  } else {
    const zip = `${out}/PresenterCompanion-${version}-${target}.zip`;
    rmSync(zip, { force: true });
    execFileSync("ditto", ["-c", "-k", ...PLAIN, "--keepParent", companionDir, zip]);
    // its files at the archive's top: unpacked into the folder it is installed as
    execFileSync("ditto", ["-c", "-k", ...PLAIN, companionDir, `${carry}/Presenter Companion.zip`]);
  }
  console.log(`built ${companionDir}`);

  // ---- the desktop app, carrying the companion
  const [appDir] = await packager({
    ...common,
    dir: desktopStage,
    name: "Presenter",
    appBundleId: "io.github.japhethlg.presenter",
    // Presenter.exe's details (Windows reads them from the file)
    win32metadata: {
      CompanyName: "Presenter",
      ProductName: "Presenter",
      FileDescription: "Presenter",
    },
    // listening for verses: macOS asks for the microphone with this, and refuses it without
    extendInfo: {
      NSMicrophoneUsageDescription:
        "Presenter listens to the preacher to suggest the Bible verses said. The sound stays on this computer.",
    },
    extraResource: [`${carry}/Presenter Companion.zip`, `${carry}/companion-version.txt`],
  });
  if (platform === "darwin") {
    const app = `${appDir}/Presenter.app`;
    signAndImage(app, "Presenter", `${out}/Presenter-${version}-${arch}.dmg`);
    console.log(`built ${app}`);
  } else {
    // one zip of the folder, to unpack anywhere and run Presenter.exe from
    const zip = `${out}/Presenter-${version}-${target}.zip`;
    rmSync(zip, { force: true });
    execFileSync("ditto", ["-c", "-k", ...PLAIN, "--keepParent", appDir, zip]);
    console.log(`built ${appDir}`);
  }
  rmSync(carry, { recursive: true, force: true });
}
rmSync(companionStage, { recursive: true, force: true });
rmSync(desktopStage, { recursive: true, force: true });
unregisterBuilds();
