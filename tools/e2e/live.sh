#!/bin/bash
# Runs the browser tests against the deployed web version, with throwaway
# accounts e2e-1… made on the server for the run and removed after it.
#
# usage: tools/e2e/live.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PASSWORD="$(openssl rand -hex 12)"
COUNT=12
api() { ssh -o ConnectTimeout=15 -o ServerAliveInterval=10 -o ServerAliveCountMax=3 clawd "docker exec presenter-api node --disable-warning=ExperimentalWarning /app/server.js $*" >/dev/null; }
cleanup() { for i in $(seq 1 $COUNT); do api remove-user "e2e-$i" || true; done; }
trap cleanup EXIT
cleanup
for i in $(seq 1 $COUNT); do api add-user "e2e-$i" "$PASSWORD"; done
E2E_URL=https://bigclawdprojects.crabdance.com/presenter/ E2E_PASSWORD="$PASSWORD" node "$ROOT/tools/e2e/web.mjs"
