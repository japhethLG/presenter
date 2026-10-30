#!/bin/bash
# Builds the web version and deploys it to clawd, as the game ports' tools/deploy.sh
# do: ssh clawd, ~/Desktop/experiments/presenter (deploy/docker-compose.yml: a static
# Caddy and the sync server, on the main proxy's network), at
# https://bigclawdprojects.crabdance.com/presenter/. The accounts and libraries are
# in the Docker volume presenter-data, which a deploy leaves alone.
#
# It deploys what is committed: uncommitted changes to the app stop it (--allow-dirty
# deploys anyway). The build's commit is in version.json next to the pages.
#
# usage: tools/deploy.sh [--dry-run] [--allow-dirty]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="$(mktemp -d)"
DRY=0; DIRTY=0
for a in "$@"; do case "$a" in --dry-run) DRY=1 ;; --allow-dirty) DIRTY=1 ;; *) echo "unknown option $a"; exit 2 ;; esac; done
if [ $DIRTY = 0 ] && [ -n "$(git -C "$ROOT" status --porcelain -- apps/web apps/server packages deploy)" ]; then
  echo "uncommitted changes: commit them first, or pass --allow-dirty"; exit 1
fi

(cd "$ROOT" && npm run build --silent)
# LibreOffice for the browser (apps/web/office.json): fetched and checked once, kept in .cache
OFFICE="$(node "$ROOT/tools/office-files.mjs")"

cp "$ROOT/deploy/docker-compose.yml" "$ROOT/deploy/Caddyfile" "$STAGE/"
cp -R "$ROOT/apps/web/dist" "$STAGE/site"
mkdir "$STAGE/server"
cp "$ROOT/apps/server/server.js" "$ROOT/apps/server/ai-helper.mjs" "$ROOT/apps/server/package.json" "$STAGE/server/"
cp "$ROOT/deploy/presenter-ai.service" "$STAGE/"
# render.html is for the render check only
rm -f "$STAGE/site/render.html"
# with their times, so rsync sees they haven't changed and sends them only once
mkdir -p "$STAGE/site/office"
cp -Rp "$OFFICE" "$STAGE/site/office/"
# the desktop app (the website's companion), as npm run release:all built it for this version: under download/,
# named in download/latest.json (apps/web/src/companion.ts). Not built: the server's downloads stay as they are.
VERSION="$(node -p "require('$ROOT/apps/desktop/package.json').version")"
MAC="Presenter-$VERSION-arm64.dmg"; INTEL="Presenter-$VERSION-x64.dmg"; WIN="Presenter-$VERSION-win32-x64.zip"
KEEP_DOWNLOADS=()
if [ -f "$ROOT/release/$MAC" ] && [ -f "$ROOT/release/$INTEL" ] && [ -f "$ROOT/release/$WIN" ]; then
  mkdir -p "$STAGE/site/download"
  cp -p "$ROOT/release/$MAC" "$ROOT/release/$INTEL" "$ROOT/release/$WIN" "$STAGE/site/download/"
  printf '{"version":"%s","mac":"%s","macIntel":"%s","windows":"%s"}\n' "$VERSION" "$MAC" "$INTEL" "$WIN" > "$STAGE/site/download/latest.json"
  echo "the companion $VERSION for download"
else
  echo "no release builds of the companion $VERSION (npm run release:all): the site's downloads stay as they are"
  KEEP_DOWNLOADS=(--exclude /site/download/)
fi
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)$([ -n "$(git -C "$ROOT" status --porcelain -- apps/web apps/server packages)" ] && echo "-dirty" || true)"
printf '{"commit":"%s","built":"%s"}\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STAGE/site/version.json"
echo "staged $COMMIT in $STAGE ($(du -sh "$STAGE" | cut -f1))"

if [ $DRY = 1 ]; then exit 0; fi
ssh clawd 'mkdir -p ~/Desktop/experiments/presenter'
rsync -a --delete ${KEEP_DOWNLOADS[@]+"${KEEP_DOWNLOADS[@]}"} "$STAGE/" clawd:Desktop/experiments/presenter/
# the AI helper (a user service running the Claude CLI there), before the container that mounts its socket
ssh clawd 'mkdir -p ~/.local/share/presenter-ai ~/.config/systemd/user \
  && cp ~/Desktop/experiments/presenter/presenter-ai.service ~/.config/systemd/user/ \
  && systemctl --user daemon-reload && systemctl --user enable presenter-ai >/dev/null 2>&1 && systemctl --user restart presenter-ai \
  && systemctl --user is-active presenter-ai'
# a changed Caddyfile or server needs a restart; new files under site/ are served at once
ssh clawd 'cd ~/Desktop/experiments/presenter && docker compose up -d 2>&1 | tail -1 && docker compose restart presenter presenter-api 2>&1 | tail -1'
echo "deployed $COMMIT to https://bigclawdprojects.crabdance.com/presenter/"
echo "accounts: ssh clawd docker exec presenter-api node /app/server.js add-user <name>   (also: passwd, remove-user, users)"
