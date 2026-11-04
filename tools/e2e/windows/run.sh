#!/bin/bash
# The Windows tests, in a Parallels VM with Microsoft Office installed, activated, and a user signed in to
# Windows (the VM's name: E2E_WINDOWS_VM, "Windows 11" by default). From the Mac:
#
#   tools/e2e/windows/run.sh              builds the Windows apps, then tests them
#   tools/e2e/windows/run.sh --no-build   tests what release/ has
#
# The Mac's home folder is the VM's drive Z: (Parallels' shared folders), so the tests read this repository
# from there. In the VM, as the signed-in user (PowerPoint's COM objects need the user's session), the apps
# are unpacked into %LOCALAPPDATA%\PresenterDev, and run there in their test mode: nothing of the system's
# touched (no login items, no links), their folders removed after. The tests run on Electron as Node.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
VM="${E2E_WINDOWS_VM:-Windows 11}"
VERSION="$(node -p "require('$ROOT/apps/desktop/package.json').version")"
case "$ROOT" in "$HOME"/*) ;; *) echo "the repository must be under the home folder (the VM's Z:)"; exit 1 ;; esac
WINROOT="Z:\\$(echo "${ROOT#"$HOME"/}" | sed 's#/#\\#g')"

[ "${1:-}" = "--no-build" ] || node "$ROOT/tools/release/package-desktop.mjs" win32-x64

# the fixtures: a deck with click animations, a Word document (the browser tests' own)
mkdir -p "$ROOT/.cache/win/fixtures" "$ROOT/.cache/win/out"
(cd "$ROOT" && node --input-type=module -e "
  import { writeFileSync } from 'node:fs';
  import { animatedDeck } from './packages/core/test/animatedDeck.ts';
  import { docx } from './packages/core/test/documentSamples.ts';
  writeFileSync('.cache/win/fixtures/Animated.pptx', animatedDeck());
  writeFileSync('.cache/win/fixtures/Sermon.docx', docx([{ text: 'Grace Alone', style: 'heading' }, ...Array.from({ length: 30 }, (_, i) => ({ text: 'Paragraph ' + (i + 1) + '. For by grace are ye saved through faith.' }))]));
")

# Electron for Windows, as the packager downloaded it: the tests' Node
ELECTRON_ZIP="$(find "$HOME/Library/Caches/electron" -name "electron-v*-win32-x64.zip" | sort | tail -1)"
[ -n "$ELECTRON_ZIP" ] || { echo "no Electron for Windows in ~/Library/Caches/electron (node tools/release/package-desktop.mjs win32-x64 downloads it)"; exit 1; }
win() { prlctl exec "$VM" --current-user "$@"; }
zpath() { echo "Z:\\$(echo "${1#"$HOME"/}" | sed 's#/#\\#g')"; }
win powershell -NoProfile -Command "
  \$d = Join-Path \$env:LOCALAPPDATA 'PresenterDev'
  Get-Process 'Presenter', 'Presenter Companion' -ErrorAction SilentlyContinue | Stop-Process -Force
  if (-not (Test-Path \"\$d\\electron\\electron.exe\")) { New-Item -ItemType Directory -Force \"\$d\\electron\" | Out-Null; tar -xf '$(zpath "$ELECTRON_ZIP")' -C \"\$d\\electron\" }
  foreach (\$app in @('pkg', 'desk')) { Remove-Item -Recurse -Force \"\$d\\\$app\" -ErrorAction SilentlyContinue; New-Item -ItemType Directory -Force \"\$d\\\$app\" | Out-Null }
  tar -xf '$WINROOT\\release\\PresenterCompanion-$VERSION-win32-x64.zip' -C \"\$d\\pkg\"
  tar -xf '$WINROOT\\release\\Presenter-$VERSION-win32-x64.zip' -C \"\$d\\desk\"
"
node_in_vm() { win cmd /c "set ELECTRON_RUN_AS_NODE=1&& \"%LOCALAPPDATA%\\PresenterDev\\electron\\electron.exe\" $*"; }
status=0
STARTED="$(win powershell -NoProfile -Command "(Get-Date).ToString('s')" | tr -d '\r')"
echo "== the companion, through its WebSocket"
node_in_vm "\"$WINROOT\\tools\\e2e\\windows\\companion.mjs\" \"%LOCALAPPDATA%\\PresenterDev\\pkg\\Presenter Companion-win32-x64\\Presenter Companion.exe\"" || status=1
# what it left of Office (a failed run: a deck still open, its show still playing), gone before the next test: the PowerPoint and Word started since
win powershell -NoProfile -Command "Get-Process POWERPNT, WINWORD -ErrorAction SilentlyContinue | ? { \$_.StartTime -gt (Get-Date '$STARTED') } | Stop-Process -Force" || true
echo "== the desktop app, installing the companion, playing a deck on the output"
node_in_vm "\"$WINROOT\\tools\\e2e\\windows\\desktop.mjs\" \"%LOCALAPPDATA%\\PresenterDev\\desk\\Presenter-win32-x64\\Presenter.exe\"" || status=1
win powershell -NoProfile -Command "Get-Process 'Presenter', 'Presenter Companion' -ErrorAction SilentlyContinue | Stop-Process -Force" || true
echo "== updates: both apps, from a website of the test's own (version 99.0.0)"
(cd "$ROOT" && node tools/e2e/windows/update-site.mjs "$ROOT" "$VERSION")
node_in_vm "\"$WINROOT\\tools\\e2e\\windows\\update.mjs\" \"%LOCALAPPDATA%\\PresenterDev\\pkg\\Presenter Companion-win32-x64\\Presenter Companion.exe\" \"%LOCALAPPDATA%\\PresenterDev\\desk\\Presenter-win32-x64\\Presenter.exe\"" || status=1
win powershell -NoProfile -Command "Get-Process 'Presenter', 'Presenter Companion' -ErrorAction SilentlyContinue | Stop-Process -Force" || true
echo "pictures in $ROOT/.cache/win/out"
exit $status
