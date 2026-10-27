#!/bin/bash
# Builds the web version and deploys it to clawd, as the game ports' tools/deploy.sh
# do: ssh clawd, ~/Desktop/experiments/presenter (deploy/docker-compose.yml: a static
# Caddy on the main proxy's network), at https://bigclawdprojects.crabdance.com/presenter/.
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
if [ $DIRTY = 0 ] && [ -n "$(git -C "$ROOT" status --porcelain -- apps/web packages deploy)" ]; then
  echo "uncommitted changes: commit them first, or pass --allow-dirty"; exit 1
fi

(cd "$ROOT" && npm run build --silent)

cp "$ROOT/deploy/docker-compose.yml" "$ROOT/deploy/Caddyfile" "$STAGE/"
cp -R "$ROOT/apps/web/dist" "$STAGE/site"
# render.html is for the render check only
rm -f "$STAGE/site/render.html"
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)$([ -n "$(git -C "$ROOT" status --porcelain -- apps/web packages)" ] && echo "-dirty" || true)"
printf '{"commit":"%s","built":"%s"}\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STAGE/site/version.json"
echo "staged $COMMIT in $STAGE ($(du -sh "$STAGE" | cut -f1))"

if [ $DRY = 1 ]; then exit 0; fi
ssh clawd 'mkdir -p ~/Desktop/experiments/presenter'
rsync -a --delete "$STAGE/" clawd:Desktop/experiments/presenter/
# a changed Caddyfile needs a restart; new files under site/ are served at once
ssh clawd 'cd ~/Desktop/experiments/presenter && docker compose up -d 2>&1 | tail -1 && docker compose restart presenter 2>&1 | tail -1'
echo "deployed $COMMIT to https://bigclawdprojects.crabdance.com/presenter/"
