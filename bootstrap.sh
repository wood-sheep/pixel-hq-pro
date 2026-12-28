#!/usr/bin/env bash
# Pixel HQ Pro — 一键引导：下载最新 release，解压后运行 install.sh
#
#   curl -fsSL https://raw.githubusercontent.com/wood-sheep/pixel-hq-pro/main/bootstrap.sh | bash
#
# 其它参数会原样传给 install.sh（--no-chat / --no-zh / --no-activate / --help）。
set -euo pipefail

REPO="${PIXEL_HQ_PRO_REPO:-wood-sheep/pixel-hq-pro}"
UA="pixel-hq-pro-bootstrap"

say() { printf 'pixel-hq-pro: %s\n' "$*"; }
die() { printf 'pixel-hq-pro: %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || die "需要 curl"
command -v tar >/dev/null 2>&1 || die "需要 tar"

url=""
if command -v gh >/dev/null 2>&1; then
  url="$(gh release view --repo "$REPO" --json assets -q '.assets[]|select(.name=="pixel-hq-pro.tar.gz")|.url' 2>/dev/null || true)"
fi
if [ -z "$url" ]; then
  url="$(curl -fsSL -A "$UA" "https://api.github.com/repos/${REPO}/releases/latest" \
    | sed -n 's/.*"browser_download_url"[[:space:]]*:[[:space:]]*"\([^"]*pixel-hq-pro\.tar\.gz\)".*/\1/p' | head -1 || true)"
fi
[ -n "$url" ] || url="https://github.com/${REPO}/releases/latest/download/pixel-hq-pro.tar.gz"

tmp="$(mktemp -d "${TMPDIR:-/tmp}/pixel-hq-pro.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
say "下载 ${url}"
curl -fsSL -A "$UA" -o "$tmp/pixel-hq-pro.tar.gz" "$url" || die "下载失败：$url"
tar xzf "$tmp/pixel-hq-pro.tar.gz" -C "$tmp"
[ -f "$tmp/pixel-hq-pro/install.sh" ] || die "压缩包里没有 install.sh"
bash "$tmp/pixel-hq-pro/install.sh" "$@"
