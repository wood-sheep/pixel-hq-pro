#!/usr/bin/env bash
# Refresh payload/ from this machine's live Herdr config (used when the theme changes).
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
DST="$HERE/payload"

if [ ! -d "$SRC/mods" ]; then
  echo "sync: no Herdr config at $SRC" >&2
  exit 1
fi

rm -rf "$DST"
mkdir -p "$DST/mods" "$DST/themes" "$DST/layouts"

while IFS= read -r m; do
  [ -n "$m" ] || continue
  src="$SRC/mods/$m"
  [ -d "$src" ] || { echo "sync: skip missing mod $m" >&2; continue; }
  extra=()
  # chat/config.json holds this machine's absolute paths; install.sh writes it again
  [ "$m" = chat ] && extra=(--exclude 'config.json')
  rsync -a \
    --exclude '*.bak-*' --exclude '*.bak' --exclude 'gpui-kit.d.ts' \
    --exclude 'jsconfig.json' --exclude '.DS_Store' --exclude '.herdr-nvim.lock' \
    --exclude '.agentflow-source' "${extra[@]+"${extra[@]}"}" \
    "$src/" "$DST/mods/$m/"
done < "$HERE/tools/mods.txt"

for t in pixel-hq pixel-hq-plus; do
  cp "$SRC/themes/$t.json" "$DST/themes/"
  cp "$SRC/layouts/$t.json" "$DST/layouts/"
  [ -f "$SRC/layouts/$t.svg" ] && cp "$SRC/layouts/$t.svg" "$DST/layouts/"
done

cp "$SRC/pond-agents.json" "$DST/"
rsync -a "$SRC/pond-figures/" "$DST/pond-figures/"

echo "sync: payload refreshed from $SRC ($(du -sh "$DST" | cut -f1))"
