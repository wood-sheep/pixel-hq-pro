# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 herdr-app-zh contributors
"""Keep herdr-app's interface Chinese while it runs.

herdr-app rewrites mods/ and frame/ from English sources embedded in the binary
on every start. The window hot-reloads JS files, so re-applying the dictionary
right after a start is enough; this watcher does that once per second, and only
reads files whose (mtime, size) changed.

Run it at login (scripts/install-autostart.ps1, systemd, launchd) or manually:
  python src/zh_watch.py
Set HERDR_ZH_INTERVAL to change the poll interval in seconds (default 1).
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from zh_dict import EXACT, TEMPLATE_WORDS
from zh_engine import translate_js
from apply_zh import APP, MODS, FRAME, INSTALLED
from zh_patches import patch_source, patchable_files, PatchError

PATCHABLE = set(patchable_files())

def patch_first(rel, src):
    """Apply the code patches for this file (English original) before translating.

    Incremental mode: an anchor already patched (mark present) counts as applied,
    so re-applying after an app rewrite is a no-op when the file is already zh.
    """
    if rel not in PATCHABLE:
        return src, 0
    try:
        return patch_source(rel, src)
    except PatchError as e:
        log(f"patch failed: {e}")
        return src, 0

INTERVAL = float(os.environ.get("HERDR_ZH_INTERVAL", "1"))
LOG = os.path.join(APP, "zh-watch.log")
LOG_MAX = 512 * 1024


def shipped_mod_dirs():
    """Herdr-owned shipped mod folder names (rewritten at every start).

    Editing them in place makes Herdr move each one to `<name>-edited` and show
    a toast on the next start, so the zh layer must not touch them.
    """
    try:
        with open(INSTALLED, encoding="utf-8") as f:
            data = json.load(f)
        return {k for k in data if isinstance(data[k], dict) and not k.startswith("layout:")}
    except (OSError, ValueError):
        return set()


def skip_shipped(path):
    """True when path lives inside a Herdr-owned shipped mod folder."""
    rel = os.path.relpath(path, MODS)
    return rel.split(os.sep, 1)[0] in shipped_mod_dirs()


def log(msg):
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}\n"
    try:
        if os.path.exists(LOG) and os.path.getsize(LOG) > LOG_MAX:
            os.replace(LOG, LOG + ".old")
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass


def scan_once(cache):
    n = 0
    for area in (MODS, FRAME):
        if not os.path.isdir(area):
            continue
        for dp, dirs, files in os.walk(area):
            if area == MODS and dp != MODS and skip_shipped(dp):
                dirs.clear()  # do not descend into Herdr-owned shipped mod folders
                continue
            for fn in files:
                if not fn.endswith(".js"):
                    continue
                p = os.path.join(dp, fn)
                try:
                    st = os.stat(p)
                except OSError:
                    continue
                key = (st.st_mtime_ns, st.st_size)
                if cache.get(p) == key:
                    continue
                try:
                    with open(p, encoding="utf-8", newline="") as f:
                        src = f.read()
                except (OSError, UnicodeDecodeError):
                    continue
                rel = os.path.relpath(p, APP)
                patched, _ = patch_first(rel, src)
                out, changed = translate_js(patched, EXACT, TEMPLATE_WORDS)
                if changed or out != src:
                    try:
                        with open(p, "w", encoding="utf-8", newline="") as f:
                            f.write(out)
                        n += 1
                        st = os.stat(p)
                    except OSError:
                        continue
                cache[p] = (st.st_mtime_ns, st.st_size)
    return n


def main():
    log(f"watcher started: {APP}")
    cache = {}
    installed_stamp = None
    while True:
        try:
            try:
                stamp = os.stat(INSTALLED).st_mtime_ns
            except OSError:
                stamp = None
            if stamp != installed_stamp:
                installed_stamp = stamp
                cache.clear()

            n = scan_once(cache)
            if n:
                log(f"re-applied {n} files")
        except Exception as e:  # a watcher must survive a single bad file
            log(f"error: {e!r}")
        time.sleep(INTERVAL)


if __name__ == "__main__":
    main()
