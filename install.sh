#!/usr/bin/env bash
# Pixel HQ Pro — Herdr 主题包一键安装
#
#   bash install.sh              安装 / 升级到当前 Herdr 配置（默认 ~/.config/herdr-app）
#   bash install.sh --no-chat    不安装/不更新 Chat（herdr-chat）
#   bash install.sh --no-zh     不安装界面汉化层（herdr-app-zh）
#   bash install.sh --no-activate 不切换布局与主题（装完自己切）
#   bash install.sh --help
#
# 环境变量：
#   HERDR_APP_HOME  Herdr 配置目录（默认 ~/.config/herdr-app）
#
# 装之前会把要覆盖的文件备份到 <Herdr 配置>/backups/pixel-hq-pro-<时间>/ 。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PAYLOAD="$HERE/payload"
VENDOR_CHAT="$HERE/vendor/herdr-chat"
TARGET="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
LAYOUT="pixel-hq-plus"
THEME="pixel-hq-plus"
DO_CHAT=1
DO_ZH=1
DO_ACTIVATE=1
WIN=0
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) WIN=1 ;; esac

say()  { printf 'pixel-hq-pro: %s\n' "$*"; }
warn() { printf 'pixel-hq-pro: %s\n' "$*" >&2; }
die()  { printf 'pixel-hq-pro: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --no-chat) DO_CHAT=0 ;;
    --no-zh) DO_ZH=0 ;;
    --no-activate) DO_ACTIVATE=0 ;;
    -h|--help) awk 'NR > 1 && /^set -e/ { exit } NR > 1' "$0"; exit 0 ;;
    *) die "未知参数 $1（--help 看用法）" ;;
  esac
  shift
done

[ -d "$PAYLOAD/mods" ] || die "找不到 payload（要把整个包解压后再运行 install.sh）"
[ -d "$TARGET" ] || die "找不到 Herdr 配置目录：${TARGET}（先打开一次 Herdr，或用 HERDR_APP_HOME 指定）"

# Windows (Git Bash): Herdr app/core and agent launchers live outside the default PATH.
# Make them discoverable for Chat agent detection, activation and the post-install checks.
if [ "$WIN" = 1 ]; then
  WIN_LOCAL="$(cygpath -u "${LOCALAPPDATA:-$HOME/AppData/Local}")"
  for d in "$WIN_LOCAL/Programs/herdr-app" "$WIN_LOCAL/Programs/herdr-core" \
           "$HOME/.qwen/bin/qwen" "$HOME/.minimax-code"; do
    [ -d "$d" ] && PATH="$d:$PATH"
  done
  export PATH
  if [ -z "${HERDR_APP_BIN:-}" ] && command -v herdr-app >/dev/null 2>&1; then
    HERDR_APP_BIN="$(command -v herdr-app)"
    export HERDR_APP_BIN
  fi
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BK="$TARGET/backups/pixel-hq-pro-$STAMP"
mkdir -p "$BK/mods" "$BK/themes" "$BK/layouts" "$BK/pond-figures"

# ---- 1. 备份要覆盖的东西 -------------------------------------------------------------
say "备份现有配置到 $BK"
for m in "$PAYLOAD"/mods/*/; do
  m="$(basename "$m")"
  [ -d "$TARGET/mods/$m" ] && cp -R "$TARGET/mods/$m" "$BK/mods/$m"
done
for f in "$PAYLOAD"/themes/*.json; do [ -f "$TARGET/themes/$(basename "$f")" ] && cp "$TARGET/themes/$(basename "$f")" "$BK/themes/"; done
for f in "$PAYLOAD"/layouts/*; do [ -f "$TARGET/layouts/$(basename "$f")" ] && cp "$TARGET/layouts/$(basename "$f")" "$BK/layouts/"; done
[ -f "$TARGET/pond-agents.json" ] && cp "$TARGET/pond-agents.json" "$BK/pond-agents.json"
[ -d "$TARGET/pond-figures" ] && cp -R "$TARGET/pond-figures/." "$BK/pond-figures/" 2>/dev/null || true

# ---- 2. mods ------------------------------------------------------------------------
say "安装 mods（$(ls "$PAYLOAD/mods" | wc -l | tr -d ' ') 个）"
mkdir -p "$TARGET/mods"
for d in "$PAYLOAD"/mods/*/; do
  m="$(basename "$d")"
  # chat/config.json 是本机绝对路径，安装时另行处理；其余 mod 原样覆盖
  saved=""
  if [ "$m" = chat ] && [ -f "$TARGET/mods/chat/config.json" ]; then
    saved="$(mktemp "${TMPDIR:-/tmp}/pixel-hq-chat-cfg.XXXXXX")"
    cp "$TARGET/mods/chat/config.json" "$saved"
  fi
  rm -rf "$TARGET/mods/$m"
  cp -R "$d" "$TARGET/mods/$m"
  if [ -n "$saved" ]; then mv "$saved" "$TARGET/mods/chat/config.json"; fi
done

# ---- 2b. 退役 mod：Agenttrail Map（place=right 会自动占一栏，已不再打包） --------------
if [ -d "$TARGET/mods/agenttrail" ]; then
  mkdir -p "$BK/retired"
  mv "$TARGET/mods/agenttrail" "$BK/retired/agenttrail"
  say "已把 Agenttrail Map 挪到备份（$BK/retired/agenttrail）"
fi

# ---- 3. 主题 / 布局 / 池塘角色 -------------------------------------------------------
say "安装主题 ${THEME}、布局 ${LAYOUT}、池塘角色"
mkdir -p "$TARGET/themes" "$TARGET/layouts"
cp -f "$PAYLOAD"/themes/*.json "$TARGET/themes/"
cp -f "$PAYLOAD"/layouts/*.json "$TARGET/layouts/"
cp -f "$PAYLOAD"/layouts/*.svg "$TARGET/layouts/" 2>/dev/null || true
cp -f "$PAYLOAD/pond-agents.json" "$TARGET/pond-agents.json"
mkdir -p "$TARGET/pond-figures"
for d in "$PAYLOAD"/pond-figures/*/; do
  n="$(basename "$d")"
  mkdir -p "$TARGET/pond-figures/$n"
  cp -R "$d." "$TARGET/pond-figures/$n/"
done

# ---- 4. Chat（herdr-chat）：装 host、写 config.json、装聊天 mod ----------------------
chat_config_ok() {
  cfg="$TARGET/mods/chat/config.json"
  [ -f "$cfg" ] || return 1
  host="$(sed -n 's/.*"host"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$cfg" | head -1)"
  [ -n "$host" ] && [ -e "$host" ]
}

if [ "$DO_CHAT" = 1 ]; then
  if chat_config_ok; then
    say "Chat 已就绪（mods/chat/config.json 指向本机 host）"
  elif [ -d "$VENDOR_CHAT" ]; then
    CHAT_DIR="$HOME/.local/share/pixel-hq-pro/herdr-chat"
    say "安装 Chat 运行时到 $CHAT_DIR"
    mkdir -p "$CHAT_DIR"
    cp -R "$VENDOR_CHAT/." "$CHAT_DIR/"
    HERDR_APP_HOME="$TARGET" HERDR_CHAT_INSTALL_CMD="pixel-hq-pro" \
      bash "$CHAT_DIR/install/app.sh" --no-layout --no-subagents || warn "Chat 安装脚本报错，Chat 可能不可用（见上面输出）"
    # 用包里中文界面的 chat mods 覆盖（config.json 是刚生成的本机路径，保留）
    for m in chat chat-agents chat-menu chat-side new-chat; do
      [ -d "$PAYLOAD/mods/$m" ] || continue
      saved=""
      if [ "$m" = chat ] && [ -f "$TARGET/mods/chat/config.json" ]; then
        saved="$(mktemp "${TMPDIR:-/tmp}/pixel-hq-chat-cfg.XXXXXX")"
        cp "$TARGET/mods/chat/config.json" "$saved"
      fi
      rm -rf "$TARGET/mods/$m"
      cp -R "$PAYLOAD/mods/$m" "$TARGET/mods/$m"
      if [ -n "$saved" ]; then mv "$saved" "$TARGET/mods/chat/config.json"; fi
    done
  else
    warn "没有 Chat 运行时（vendor/herdr-chat 缺失），跳过 Chat"
  fi
fi

# ---- 5. 界面汉化层（herdr-app-zh）：词典替换 mods/、frame/ 的 JS 并守护重施 ----------
if [ "$DO_ZH" = 1 ] && [ -d "$HERE/vendor/herdr-app-zh" ]; then
  ZH_DIR="$HOME/.local/share/pixel-hq-pro/herdr-app-zh"
  say "安装界面汉化层到 ${ZH_DIR}"
  mkdir -p "$ZH_DIR"
  cp -R "$HERE/vendor/herdr-app-zh/." "$ZH_DIR/"
  # On Windows, python3 often resolves to the Microsoft Store stub. Prefer a
  # working interpreter (usually python.exe) instead of trusting the name alone.
  PY=""
  PY_NAMES="python3 python"
  [ "$WIN" = 1 ] && PY_NAMES="python python3 py"
  for c in $PY_NAMES; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' >/dev/null 2>&1; then
      PY="$c"
      break
    fi
  done
  if [ -n "$PY" ]; then
    HERDR_APP_HOME="$TARGET" "$PY" "$ZH_DIR/src/apply_zh.py" >/dev/null 2>&1 || warn "汉化应用脚本报错（见 ${PY} ${ZH_DIR}/src/apply_zh.py）"
    if [ "$(uname -s)" = "Darwin" ]; then
      PLIST="$HOME/Library/LaunchAgents/io.github.herdr-app-zh.plist"
      mkdir -p "$HOME/Library/LaunchAgents"
      cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>io.github.herdr-app-zh</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/bin/python3</string>
        <string>${ZH_DIR}/src/zh_watch.py</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>HERDR_APP_HOME</key>
        <string>${TARGET}</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/herdr-app-zh.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/herdr-app-zh.log</string>
</dict>
</plist>
PLIST_EOF
      launchctl bootout "gui/$(id -u)/io.github.herdr-app-zh" >/dev/null 2>&1 || true
      launchctl bootstrap "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 \
        || launchctl load -w "$PLIST" >/dev/null 2>&1 \
        || warn "没能启动汉化守护（launchd），需要时手动跑：python3 ${ZH_DIR}/src/zh_watch.py"
      say "汉化守护已设为登录自启（launchd：io.github.herdr-app-zh）"
    elif [ "$WIN" = 1 ]; then
      PS1="$ZH_DIR/scripts/install-autostart.ps1"
      if [ "$TARGET" != "$HOME/.config/herdr-app" ]; then
        say "自定义 HERDR_APP_HOME：跳过 Windows 登录自启（请用目标目录的 HERDR_APP_HOME 手动运行 pythonw \"$(cygpath -w "$ZH_DIR/src/zh_watch.py")\"）"
      elif command -v powershell.exe >/dev/null 2>&1; then
        WIN_PS1="$(cygpath -w "$PS1")"
        # Re-running the installer must not leave a second pythonw watcher behind.
        powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$WIN_PS1" -Uninstall >/dev/null 2>&1 || true
        if powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$WIN_PS1" >/dev/null 2>&1; then
          say "汉化守护已设为登录自启（Windows：HKCU Run / HerdrChineseWatcher）"
        else
          warn "没能启动汉化守护（Windows），需要时手动运行：pythonw \"$(cygpath -w "$ZH_DIR/src/zh_watch.py")\""
        fi
      else
        warn "找不到 powershell.exe，跳过汉化自启；需要时手动运行：pythonw \"$(cygpath -w "$ZH_DIR/src/zh_watch.py")\""
      fi
    else
      say "非 macOS：需要常驻汉化请自行运行 python3 ${ZH_DIR}/src/zh_watch.py（或参考 vendor/herdr-app-zh/scripts 里的 service 文件）"
    fi
  else
    warn "缺可用的 Python 3.8+，跳过界面汉化（装好后再跑：HERDR_APP_HOME=${TARGET} python3 ${ZH_DIR}/src/apply_zh.py）"
  fi
fi

# ---- 6. 切换到主题与布局 --------------------------------------------------------------
if [ "$DO_ACTIVATE" = 1 ] && command -v herdr-app >/dev/null 2>&1; then
  say "切换布局 $LAYOUT 与主题 $THEME"
  HERDR_APP_HOME="$TARGET" herdr-app do layout.switch "{\"name\":\"$LAYOUT\"}" >/dev/null 2>&1 || warn "没能切换布局（Herdr 没在运行？）稍后手动切：⌘⇧L"
  HERDR_APP_HOME="$TARGET" herdr-app do app.theme "{\"name\":\"$THEME\"}" >/dev/null 2>&1 || true
fi

# ---- 7. 校验几个关键 mod -------------------------------------------------------------
if command -v herdr-app >/dev/null 2>&1; then
  bad=0
  for m in company-agents company-spaces company-usage ccline chat agentflow-pilot; do
    [ -d "$TARGET/mods/$m" ] || continue
    if ! HERDR_APP_HOME="$TARGET" herdr-app check "$TARGET/mods/$m" >/dev/null 2>&1; then
      warn "check 失败：mods/$m"
      bad=1
    fi
  done
  [ "$bad" = 0 ] && say "关键 mod check 通过"
fi

say "完成。布局：${LAYOUT}，主题：$THEME"
say "回滚：把 $BK 里的 mods / themes / layouts / pond-* 拷回 $TARGET 即可"
