#!/bin/bash
# Builds apps/desktop/bin/capture-window (apps/desktop/native/capture-window.swift):
# one binary for Apple-chip and Intel Macs, signed ad hoc (arm64 Macs run only
# signed code). Needs Apple's Command Line Tools (xcode-select --install).
# tools/package-desktop.mjs runs it for a Mac build; run it by hand for
# `npm run desktop`.
set -euo pipefail
cd "$(dirname "$0")/.."
src=apps/desktop/native/capture-window.swift
out=apps/desktop/bin/capture-window
mkdir -p apps/desktop/bin
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for arch in arm64 x86_64; do
  swiftc -O -target "$arch-apple-macos12.3" -o "$tmp/$arch" "$src"
done
lipo -create -output "$out" "$tmp/arm64" "$tmp/x86_64"
codesign --force --sign - "$out"
echo "built $out"
