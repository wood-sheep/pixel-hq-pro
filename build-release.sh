#!/usr/bin/env bash
# Build the release tarball: dist/pixel-hq-pro.tar.gz (top-level dir pixel-hq-pro/)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
VER="$(cat "$HERE/VERSION")"
OUT="$HERE/dist"
STAGE="$OUT/pixel-hq-pro"
cd "$HERE"
bash tools/sync.sh
rm -rf "$STAGE"
mkdir -p "$STAGE"
cp -R install.sh bootstrap.sh README.md VERSION LICENSE payload vendor tools "$STAGE/"
# 不把维护脚本再打进包：只留说明
rm -f "$STAGE/tools/sync.sh"
find "$STAGE" -name '.DS_Store' -delete 2>/dev/null || true
( cd "$OUT" && COPYFILE_DISABLE=1 tar czf "pixel-hq-pro.tar.gz" "pixel-hq-pro" )
echo "dist/pixel-hq-pro.tar.gz ($(du -h "$OUT/pixel-hq-pro.tar.gz" | cut -f1))  version $VER"
