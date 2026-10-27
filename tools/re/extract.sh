#!/bin/bash
# Unpacks the EasyWorship DMG into reference/extract (git-ignored):
#   app/       the arm64 slice of the main binary and its strings
#   plugins/   Plugins.zip: bundled Bibles, demo package, shapes, transitions, web pages
#   demo/      plugins/Packages/demo.v5.ewpck unzipped: the demo profile databases and media
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
dmg="${1:-$root/reference/EasyWorship-8.0.49.dmg}"
out="$root/reference/extract"
mnt="$(mktemp -d)"

hdiutil attach -nobrowse -readonly -mountpoint "$mnt" "$dmg" >/dev/null
trap 'hdiutil detach "$mnt" >/dev/null' EXIT
contents="$mnt/EasyWorship.app/Contents"

rm -rf "$out" && mkdir -p "$out/app" "$out/plugins" "$out/demo"
unzip -q "$contents/Resources/Plugins.zip" -d "$out/plugins"
unzip -q "$out/plugins/Packages/demo.v5.ewpck" -d "$out/demo"
lipo -thin arm64 "$contents/MacOS/EasyWorship" -output "$out/app/EasyWorship.arm64"
strings -n 6 "$out/app/EasyWorship.arm64" > "$out/app/strings8.txt"
python3 -I "$root/tools/re/u16strings.py" "$out/app/EasyWorship.arm64" > "$out/app/strings16.txt"
echo "extracted to $out"
