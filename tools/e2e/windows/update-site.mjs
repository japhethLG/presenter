// The website for the Windows update test (tools/e2e/windows/update.mjs), made on the Mac by run.sh: the
// Windows zips release/ has, made "newer" (version 99.0.0 in each app's package.json, in its archive), and a
// latest.json naming them, with their SHA-256 and size, in .cache/win/update-site.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as asar from "@electron/asar";

const [root, version] = process.argv.slice(2);
const NEW = "99.0.0";
const site = join(root, ".cache/win/update-site");
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
const names = {
  companion: `PresenterCompanion-${NEW}-win32-x64.zip`,
  desktop: `Presenter-${NEW}-win32-x64.zip`,
};
for (const [which, out] of Object.entries(names)) {
  const zip = join(
    root,
    "release",
    which === "companion"
      ? `PresenterCompanion-${version}-win32-x64.zip`
      : `Presenter-${version}-win32-x64.zip`,
  );
  const dir = mkdtempSync(`${tmpdir()}/presenter-update-win-`);
  execFileSync("ditto", ["-x", "-k", zip, dir]);
  const [folder] = readdirSync(dir);
  const archive = join(dir, folder, "resources/app.asar");
  const unpacked = mkdtempSync(`${tmpdir()}/presenter-update-asar-`);
  asar.extractAll(archive, unpacked);
  const pkg = JSON.parse(readFileSync(join(unpacked, "package.json"), "utf8"));
  writeFileSync(join(unpacked, "package.json"), JSON.stringify({ ...pkg, version: NEW }, null, 2));
  rmSync(archive);
  await asar.createPackage(unpacked, archive);
  // as tools/release/package-desktop.mjs zips for Windows: the app's folder, without a Mac's resource forks and attributes
  execFileSync("ditto", [
    "-c",
    "-k",
    "--norsrc",
    "--noextattr",
    "--noqtn",
    "--keepParent",
    join(dir, folder),
    join(site, out),
  ]);
  rmSync(dir, { recursive: true, force: true });
  rmSync(unpacked, { recursive: true, force: true });
}
const about = (f) => ({
  sha256: createHash("sha256")
    .update(readFileSync(join(site, f)))
    .digest("hex"),
  size: statSync(join(site, f)).size,
});
writeFileSync(
  join(site, "latest.json"),
  JSON.stringify({
    version: NEW,
    mac: "none.dmg",
    macIntel: "none.dmg",
    windows: names.companion,
    desktop: { mac: "none.dmg", macIntel: "none.dmg", windows: names.desktop },
    files: Object.fromEntries(Object.values(names).map((f) => [f, about(f)])),
  }),
);
console.log(`update site: ${Object.values(names).join(", ")}`);
