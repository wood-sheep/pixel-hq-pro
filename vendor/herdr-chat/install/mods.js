import { createRequire as __herdrChatRequire } from 'node:module'; const require = __herdrChatRequire(import.meta.url);

// install/mods.ts
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
var HEADER = (from) => `// Herdr's shipped ${from}, copied by herdr-chat's install.sh. Don't edit: the next install replaces it.
`;
var DEFAULT_VIEW = /^export default class \w+ extends View\b/m;
var RULES = join(dirname(fileURLToPath(import.meta.url)), "..", "herdr-app", "mods", "chat-rules.js");
function methodBody(src, name) {
  const m = new RegExp(`^(\\s+)${name}\\([^)]*\\)\\s*\\{`, "m").exec(src);
  if (!m) return null;
  const rest = src.slice(m.index + m[0].length);
  const next = new RegExp(`^${m[1]}(?:async\\s+)?[A-Za-z_]\\w*\\([^)]*\\)\\s*\\{`, "m").exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}
function handsListToTrack(body) {
  const handed = /\b(?:let|const) list = agents\(\)[^]*?\n\s*this\.track\(list, /.exec(body);
  if (!handed) return "track";
  return /\.when\(a\.focused,/.test(body.slice(handed.index + handed[0].length)) ? "ok" : "focused";
}
function agentsBase(src) {
  if (!DEFAULT_VIEW.test(src)) return { ok: false, why: "mods/agents/main.js has no `export default class \u2026 extends View`" };
  const peek = methodBody(src, "peek");
  if (peek === null) return { ok: false, why: "mods/agents/main.js defines no peek(addr) method" };
  if (!/terminal\.peek/.test(peek)) return { ok: false, why: "mods/agents/main.js's peek() no longer runs terminal.peek" };
  const row = methodBody(src, "subRow");
  if (row === null) return { ok: false, why: "mods/agents/main.js has no subRow() (the sub-agent rows)" };
  if (!/on_click\([^)]*\)\s*=>[^\n]*this\.peek\(/.test(row)) return { ok: false, why: "a sub-agent row's click no longer calls this.peek(): the chat override would never run" };
  if (methodBody(src, "track") === null) return { ok: false, why: "mods/agents/main.js defines no track(list, now) method" };
  const render = methodBody(src, "render");
  if (render === null) return { ok: false, why: "mods/agents/main.js has no render()" };
  const handed = handsListToTrack(render);
  if (handed === "track") return { ok: false, why: "mods/agents/main.js's render() no longer hands agents() to this.track(list, \u2026): a chat's agent couldn't show as focused" };
  if (handed === "focused") return { ok: false, why: "mods/agents/main.js's rows no longer highlight from a.focused: a chat's agent couldn't show as focused" };
  return { ok: true, files: { "agents-base.js": HEADER("mods/agents/main.js") + src } };
}
function sideBase(files) {
  const main2 = files["main.js"], agents = files["agents.js"];
  if (main2 === void 0 || agents === void 0) return { ok: false, why: "mods/sheet-side has no main.js or agents.js" };
  if (!DEFAULT_VIEW.test(main2)) return { ok: false, why: "mods/sheet-side/main.js has no `export default class \u2026 extends View`" };
  if (!/import \{[^}]*\bAgentList\b[^}]*\} from "\.\/agents\.js"/.test(main2)) return { ok: false, why: "mods/sheet-side/main.js no longer imports AgentList from ./agents.js" };
  if (!/\bthis\.agents = new AgentList\(/.test(methodBody(main2, "init") ?? "")) return { ok: false, why: "mods/sheet-side/main.js's init() no longer builds this.agents as an AgentList" };
  if (!/^export class AgentList\b/m.test(agents)) return { ok: false, why: "mods/sheet-side/agents.js no longer exports class AgentList" };
  if (methodBody(agents, "track") === null) return { ok: false, why: "mods/sheet-side/agents.js's AgentList defines no track(list, now)" };
  const rows = methodBody(agents, "rows");
  if (rows === null) return { ok: false, why: "mods/sheet-side/agents.js's AgentList has no rows()" };
  const handed = handsListToTrack(rows);
  if (handed === "track") return { ok: false, why: "sheet-side's rows() no longer hands agents() to this.track(list, \u2026): a chat's agent couldn't show as focused" };
  if (handed === "focused") return { ok: false, why: "sheet-side's rows no longer highlight from a.focused: a chat's agent couldn't show as focused" };
  const sub = methodBody(agents, "subRow");
  if (sub === null) return { ok: false, why: "mods/sheet-side/agents.js's AgentList has no subRow() (the sub-agent rows)" };
  if (!/^\s*return h_flex\(\)/m.test(sub) || !/\.on_click\([^\n]*"terminal\.peek"/.test(sub)) return { ok: false, why: "sheet-side's subRow() no longer returns one row whose click peeks: a chat sub-agent couldn't open as the chat" };
  const out = {};
  for (const [f, src] of Object.entries(files)) out[`sheet-side-base/${f}`] = f.endsWith(".js") ? HEADER(`mods/sheet-side/${f}`) + src : src;
  return { ok: true, files: out };
}
function menuBase(src) {
  if (!DEFAULT_VIEW.test(src)) return { ok: false, why: "mods/menu/main.js has no `export default class \u2026 extends View`" };
  if (methodBody(src, "render") === null) return { ok: false, why: "mods/menu/main.js has no render()" };
  return { ok: true, files: { "menu-base.js": HEADER("mods/menu/main.js") + src } };
}
var main = (check) => (files) => files["main.js"] === void 0 ? { ok: false, why: "no main.js" } : check(files["main.js"]);
var BASES = [
  { mod: "chat-agents", shipped: "agents", rules: true, check: main(agentsBase) },
  { mod: "chat-side", shipped: "sheet-side", rules: true, check: sideBase, since: "0.1.19" },
  { mod: "chat-menu", shipped: "menu", rules: false, check: main(menuBase) }
];
function readShipped(dir) {
  const out = {};
  for (const f of readdirSync(dir)) if (f.endsWith(".js") || f === "mod.json") out[f] = readFileSync(join(dir, f), "utf8");
  return out;
}
function writeBases(shippedDir, stageDir, rules = RULES) {
  const out = {};
  const started = BASES.some((b) => existsSync(join(shippedDir, b.shipped, "main.js")));
  for (const b of BASES) {
    const src = join(shippedDir, b.shipped);
    if (!existsSync(join(src, "main.js"))) {
      out[b.mod] = started && "since" in b ? `absent: this Herdr has no mods/${b.shipped} (Herdr ${b.since}+)` : `no ${join(src, "main.js")} (start the app once, so it writes its own mods)`;
      continue;
    }
    const r = b.check(readShipped(src));
    if (!r.ok) {
      out[b.mod] = r.why;
      continue;
    }
    const to = join(stageDir, b.mod);
    if (existsSync(to)) {
      const files = b.rules ? { ...r.files, "chat-rules.js": readFileSync(rules, "utf8") } : r.files;
      for (const [f, text] of Object.entries(files)) {
        mkdirSync(dirname(join(to, f)), { recursive: true });
        writeFileSync(join(to, f), text);
      }
    }
    out[b.mod] = "ok";
  }
  return out;
}
if (true) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "bases" && a && b) process.stdout.write(JSON.stringify(writeBases(a, b)) + "\n");
  else {
    process.stderr.write("usage: node install/mods.ts bases <shipped mods dir> <stage dir>\n");
    process.exit(2);
  }
}
export {
  BASES,
  agentsBase,
  menuBase,
  sideBase,
  writeBases
};
