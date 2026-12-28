import { createRequire as __herdrChatRequire } from 'node:module'; const require = __herdrChatRequire(import.meta.url);

// install/keys.ts
import { existsSync, readFileSync as readFileSync2, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { join } from "node:path";

// herdr-app/mods/chat/chord.js
var MAC_ORDER = ["ctrl", "alt", "shift", "cmd"];
var ORDER = ["cmd", "ctrl", "alt", "shift"];
var ALIAS = { super: "cmd", win: "cmd" };
var GLYPH = { cmd: "\u2318", ctrl: "\u2303", alt: "\u2325", shift: "\u21E7" };
var WORD = { cmd: "Super", ctrl: "Ctrl", alt: "Alt", shift: "Shift" };
var MAC_KEYS = { tab: "\u21E5", enter: "\u21A9", escape: "Esc", up: "\u2191", down: "\u2193", left: "\u2190", right: "\u2192", space: "Space", backspace: "\u232B" };
var KEYS = { tab: "Tab", enter: "Enter", escape: "Esc", up: "\u2191", down: "\u2193", left: "\u2190", right: "\u2192", space: "Space", backspace: "Backspace", pageup: "PageUp", pagedown: "PageDown" };
var capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function step(text, mac) {
  const parts = text.toLowerCase().split("-");
  const key = parts[parts.length - 1] === "" ? (parts.pop(), "-") : parts.pop();
  const mods = parts.filter(Boolean).map((m) => m === "secondary" ? mac ? "cmd" : "ctrl" : ALIAS[m] ?? m);
  return {
    key,
    mods: (mac ? MAC_ORDER : ORDER).filter((m) => mods.includes(m)),
    other: [...new Set(mods.filter((m) => !ORDER.includes(m)))]
  };
}
function keyLabel(chord, mac) {
  return chord.split(" ").map((text) => {
    const { key, mods, other } = step(text, mac);
    const name = (mac ? MAC_KEYS : KEYS)[key] ?? (key.length === 1 ? key.toUpperCase() : capital(key));
    if (mac) return other.map((m) => `${capital(m)}+`).join("") + mods.map((m) => GLYPH[m]).join("") + name;
    return [...other.map(capital), ...mods.map((m) => WORD[m]), name].join("+");
  }).join(" ");
}

// install/file.ts
import { lstatSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
function linkEnd(path) {
  for (let hops = 0; hops < 40; hops++) {
    let link;
    try {
      link = lstatSync(path).isSymbolicLink() ? readlinkSync(path) : "";
    } catch {
      return path;
    }
    if (!link) return path;
    path = resolve(realpathSync(dirname(path)), link);
  }
  throw new Error(`${path}: too many levels of symbolic links`);
}
var readOrNull = (f) => {
  try {
    return readFileSync(f, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
};
function replaceFile(path, change) {
  const file = linkEnd(path);
  const tmp = resolve(dirname(file), `.${basename(file)}.herdr-chat.tmp`);
  const writing = (step2) => {
    try {
      step2();
    } catch (e) {
      throw new Error(`can't write ${file}${file === path ? "" : ` (${path} links to it)`}: ${e instanceof Error ? e.message : e}`);
    }
  };
  for (let i = 0; i < 5; i++) {
    const before = readOrNull(file);
    const after = change(before);
    if (after === null) return false;
    try {
      writing(() => writeFileSync(tmp, after));
      if (readOrNull(file) !== before) continue;
      writing(() => renameSync(tmp, file));
      return true;
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  throw new Error(`${path} keeps changing; run the install again`);
}

// install/keys.ts
var NAMES = ["open", "pi", "claude", "codex", "agy", "omp", "devin", "continue"];
var ACTION = { open: "mod.open:new-chat", pi: "new-chat.pi", claude: "new-chat.claude", codex: "new-chat.codex", agy: "new-chat.agy", omp: "new-chat.omp", devin: "new-chat.devin", continue: "new-chat.continue" };
var TITLE = { open: "New chat", pi: "Pi chat", claude: "Claude Code chat", codex: "Codex chat", agy: "Antigravity chat", omp: "omp chat", devin: "Devin chat", continue: "Continue as chat" };
function defaults(platform) {
  return platform === "darwin" ? { open: "cmd-i", fallback: "cmd-j a" } : { open: "ctrl-alt-shift-p", fallback: null };
}
function readPrefs(raw) {
  const prefs = {};
  const errors = [];
  const g = raw?.global;
  if (g === void 0) return { prefs, errors };
  if (!g || typeof g !== "object" || Array.isArray(g)) return { prefs, errors: ['"global" is not an object: the defaults apply'] };
  for (const [k, v] of Object.entries(g)) {
    if (!NAMES.includes(k)) {
      errors.push(`"global": unknown "${k}" (known: ${NAMES.join(", ")})`);
      continue;
    }
    const list = v === null ? null : typeof v === "string" ? [v] : Array.isArray(v) && v.every((x) => typeof x === "string") ? v : void 0;
    if (list === void 0) {
      errors.push(`"global"."${k}": a chord, a list of chords or null`);
      continue;
    }
    const bad = (list ?? []).filter((c) => !c.trim() || c !== c.trim());
    if (bad.length) {
      errors.push(`"global"."${k}": not a chord: ${JSON.stringify(bad[0])}`);
      continue;
    }
    prefs[k] = list;
  }
  return { prefs, errors };
}
function owned(rec) {
  return { ...rec?.global ?? {} };
}
function restore(g, own) {
  const out = [];
  for (const [k, { action, was }] of Object.entries(own)) {
    if (g[k] !== action) continue;
    if (was == null) delete g[k];
    else g[k] = was;
    out.push(k);
  }
  return out;
}
function apply(doc, rec, o) {
  const g = doc.global ??= {};
  restore(g, owned(rec));
  const own = {};
  const lines = [];
  const bound = {};
  const p = (c) => keyLabel(c, o.platform === "darwin");
  const term = doc.terminal ?? {};
  const bind = (n, chord) => {
    const was = g[chord];
    if (own[chord]) {
      lines.push(`${TITLE[n]}: ${p(chord)} is another chat key's already; not bound twice`);
      return;
    }
    if (was !== void 0 && was !== ACTION[n]) lines.push(`${TITLE[n]}: ${p(chord)} replaces ${was} (uninstall puts it back)`);
    g[chord] = ACTION[n];
    own[chord] = { action: ACTION[n], was: was ?? null };
    if (term[chord] && term[chord] !== "terminal") lines.push(`${TITLE[n]}: in a terminal, ${p(chord)} is the terminal section's ${term[chord]}`);
    bound[n] ??= chord;
  };
  for (const n of NAMES) {
    const chosen = o.prefs[n];
    if (n !== "open" && !o.direct && chosen?.length) {
      lines.push(`${TITLE[n]}: ${chosen.map(p).join(", ")} not bound: it needs the layout's new-chat copy (install without --no-layout)`);
      continue;
    }
    if (chosen === null) continue;
    if (chosen !== void 0) {
      for (const c of chosen) bind(n, c);
      continue;
    }
    if (n !== "open") continue;
    const d = defaults(o.platform);
    const free = (c) => g[c] === void 0 || g[c] === ACTION.open;
    if (free(d.open)) bind(n, d.open);
    else if (d.fallback && free(d.fallback)) {
      lines.push(`${p(d.open)} is taken (${g[d.open]}): New chat is ${p(d.fallback)} instead. To choose: "global": {"open": "<chord>"} in data/herdr-chat/keys.json, then install again`);
      bind(n, d.fallback);
    } else lines.push(`${p(d.open)}${d.fallback ? ` and ${p(d.fallback)} are` : " is"} taken: New chat has no key. To choose: "global": {"open": "<chord>"} in data/herdr-chat/keys.json, then install again`);
  }
  return { own, lines, bound };
}
function summary(bound, platform) {
  const parts = NAMES.filter((n) => bound[n]).map((n) => `${TITLE[n]}: ${keyLabel(bound[n], platform === "darwin")}`);
  return parts.length ? parts.join(" \xB7 ") : "New chat: no key (Herdr's mod.open:new-chat opens it)";
}
function editKeys(path, edit) {
  return replaceFile(path, (before) => {
    const doc = before === null ? {} : JSON.parse(before);
    const was = JSON.stringify(doc);
    edit(doc);
    return JSON.stringify(doc) === was ? null : JSON.stringify(doc, null, 2) + "\n";
  });
}
var readJson = (f) => {
  try {
    return JSON.parse(readFileSync2(f, "utf8"));
  } catch {
    return null;
  }
};
function install(home, o) {
  const state = join(home, "data", "herdr-chat");
  const recFile = join(state, "install.json");
  const mine = existsSync(join(state, "keys.json")) ? readJson(join(state, "keys.json")) : {};
  const lines = [];
  if (mine === null) lines.push("data/herdr-chat/keys.json isn't valid JSON: the default keys apply");
  const { prefs, errors } = readPrefs(mine ?? {});
  lines.push(...errors.map((e) => `data/herdr-chat/keys.json: ${e}`));
  let plan = { own: {}, lines: [], bound: {} };
  const rec = readJson(recFile);
  editKeys(join(home, "keys.json"), (doc) => {
    plan = apply(doc, rec, { prefs, platform: o.platform, direct: o.direct });
  });
  writeFileSync2(recFile, JSON.stringify({ version: 2, global: plan.own }, null, 2) + "\n");
  return [...lines, ...plan.lines, `=${summary(plan.bound, o.platform)}`];
}
function uninstall(home) {
  const recFile = join(home, "data", "herdr-chat", "install.json");
  const rec = readJson(recFile);
  let undone = [];
  if (existsSync(join(home, "keys.json"))) editKeys(join(home, "keys.json"), (doc) => {
    undone = restore(doc.global ?? {}, owned(rec));
  });
  rmSync2(recFile, { force: true });
  return [undone.length ? `keys: ${undone.join(", ")} back to what they were` : "keys: nothing of ours in keys.json"];
}
if (true) {
  const [cmd, home, ...rest] = process.argv.slice(2);
  const value = (f) => {
    const i = rest.indexOf(f);
    return i >= 0 ? rest[i + 1] ?? null : null;
  };
  if (!home || cmd !== "install" && cmd !== "uninstall") {
    process.stderr.write("usage: node install/keys.ts install|uninstall <app home> [--no-direct] [--platform darwin|linux]\n");
    process.exit(2);
  }
  try {
    const lines = cmd === "install" ? install(home, { direct: !rest.includes("--no-direct"), platform: value("--platform") ?? process.platform }) : uninstall(home);
    for (const l of lines) process.stdout.write(l.startsWith("=") ? `${l.slice(1)}
` : `herdr-chat: ${l}
`);
  } catch (e) {
    process.stderr.write(`herdr-chat: keys: ${e instanceof Error ? e.message : e}
`);
    process.exit(1);
  }
}
export {
  ACTION,
  NAMES,
  TITLE,
  apply,
  defaults,
  install,
  owned,
  readPrefs,
  restore,
  summary,
  uninstall
};
