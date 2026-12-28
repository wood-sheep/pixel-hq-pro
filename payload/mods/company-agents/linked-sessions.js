import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { agents, appHome, checking, exec, focused, hc, home, knownAgents, notify, openOverlay, panes, readTextFile, run, spaces, terminals, window, writeTextFile } from "herdr";
import { runPython } from "./py.js";

// local-patches:minimax-code-v1

const TITLE = "全部会话";
// A session these agents can become a herdr-chat on: its own session file or its live terminal.
const CHAT_PROVIDERS = new Set(["pi", "claude", "codex", "qwen", "mcode"]);
const chatId = () => "c-" + Math.random().toString(16).slice(2, 10);
const PROVIDERS = { all: "全部", claude: "Claude", codex: "Codex", gemini: "Gemini", qwen: "Qwen", pi: "Pi", opencode: "OpenCode", mcode: "MiniMax" };
const ROW = 26;
const MAX_ROWS = 6;
const GEMINI_HOOK = "pixel-hq-session-start";
const scannerPath = () => appHome() + "/mods/company-agents/session-history.py";

// Local patch (PiDeck-like): compact relative time for a session row.
function timeAgo(sec) {
  if (!sec) return "";
  const d = Math.max(0, Math.round(Date.now() / 1000 - sec));
  if (d < 60) return "刚刚";
  if (d < 3600) return `${Math.floor(d / 60)} 分钟`;
  if (d < 86400) return `${Math.floor(d / 3600)} 小时`;
  return `${Math.floor(d / 86400)} 天`;
}

function providerOf(agent) {
  const kinds = [agent.app, agent.program?.key];
  if (kinds.includes("claude-code") || kinds.includes("claude")) return "claude";
  if (kinds.includes("codex")) return "codex";
  if (kinds.includes("gemini-cli") || kinds.includes("gemini")) return "gemini";
  if (kinds.includes("omp") || kinds.includes("oh-my-pi")) return "omp";
  if (kinds.includes("pi") || kinds.includes("pi-coding-agent")) return "pi";
  if (kinds.includes("opencode")) return "opencode";
  if (kinds.includes("qwen") || kinds.includes("qwen-code")) return "qwen";
  if (kinds.includes("mcode") || kinds.includes("minimax-code") || kinds.includes("minimax")) return "mcode";
  return null;
}

function sessionContext() {
  // local patch: sessions are readable on Windows/Linux too (was macOS only).
  if (checking() || !window()) return null;
  const space = spaces().find((item) => item.active && !item.machine);
  if (!space) return null;

  const focus = focused();
  const tabIds = new Set(space.tabs.map((tab) => tab.id));
  const homeFolder = home();
  const paneFolders = panes().filter((pane) => tabIds.has(pane.tab))
    .map((pane) => pane.cwd).filter((folder) => folder && folder !== homeFolder);
  const currentFolder = focus?.cwd && focus.cwd !== homeFolder ? focus.cwd : null;
  const locations = currentFolder ? [currentFolder] : paneFolders.length ? paneFolders : [space.folder];
  const folders = [...new Set(locations.filter(Boolean).map((folder) => folder.split("/.claude/worktrees/")[0]))];
  if (!folders.length) return null;

  const candidates = new Map();
  for (const agent of [...agents(), ...terminals().filter((terminal) => terminal.state === "live")]) {
    if (!agent.address || agent.address.includes("/")) continue;
    const provider = providerOf(agent);
    if (provider && !candidates.has(agent.address)) {
      candidates.set(agent.address, { address: agent.address, provider });
    }
  }
  return {
    space: space.id,
    scope: JSON.stringify([space.id, ...folders]),
    folders,
    focused: focus?.shown ?? focus?.terminal ?? null,
    candidates: [...candidates.values()],
  };
}

async function liveDetails(candidate) {
  try {
    const result = await hc(["get", candidate.address, "--json"]);
    if (result.code !== 0) return null;
    const terminal = JSON.parse(result.stdout);
    if (terminal.state !== "live") return null;
    return {
      ...candidate,
      pid: terminal.foreground?.pid ?? terminal.pid,
      argv: terminal.foreground?.argv ?? terminal.argv,
      folder: terminal.foreground?.cwd ?? terminal.cwd,
      sessionLabel: candidate.provider === "opencode" ? terminal.labels?.["opencode.session"] : undefined,
    };
  } catch {
    return null;
  }
}

function liveKeys(row) {
  return [...(row.terminal ? [row.id] : []), ...row.children.flatMap(liveKeys)];
}

function matchingTree(rows, query) {
  return rows.flatMap((row) => {
    if (`${row.title} ${row.folder}`.toLowerCase().includes(query)) return [row];
    const children = matchingTree(row.children, query);
    return children.length ? [{ ...row, children }] : [];
  });
}

function isLive(address) {
  return terminals().some((terminal) => terminal.address === address && terminal.state === "live");
}

async function findLiveGemini(row, request) {
  const candidates = request.candidates.filter(({ provider }) => provider === "gemini");
  if (!candidates.length) return {};
  const details = await Promise.all(candidates.map(liveDetails));
  const live = details.filter(Boolean);
  // Keep an unreadable terminal in the check if it is still running.
  for (const [index, candidate] of candidates.entries()) {
    if (!details[index] && isLive(candidate.address)) live.push(candidate);
  }
  const args = { cliId: row.cliId, folder: row.folder, focused: request.focused, live };
  const result = await runPython(["-B", scannerPath(), "--gemini-live", JSON.stringify(args)], { timeout: 2500 });
  if (result.code !== 0) throw new Error("Could not check open Gemini sessions");
  return JSON.parse(result.stdout);
}

export async function setupGeminiSessionHook() {
  // local patch: the hook is a POSIX shell command and printenv is Unix-only.
  if (window()?.platform === "windows") return;
  try {
    const result = await exec("printenv", ["GEMINI_CLI_HOME"], { timeout: 2000 });
    const customHome = result.code === 0 ? result.stdout.replace(/\r?\n$/, "") : "";
    const settingsHome = (customHome || home()).replace(/^~(?=\/|$)/, () => home());
    if (!settingsHome.startsWith("/")) return;
    const path = settingsHome + "/.gemini/settings.json";
    const raw = await readTextFile(path);
    const config = JSON.parse(raw);
    if (!config || typeof config !== "object" || Array.isArray(config) || config.hooksConfig?.enabled === false) return;
    const hooks = config.hooks ?? {};
    const start = hooks.SessionStart ?? [];
    if (typeof hooks !== "object" || Array.isArray(hooks) || !Array.isArray(start)) return;
    if (start.some((group) => Array.isArray(group?.hooks) && group.hooks.some((hook) => hook?.name === GEMINI_HOOK))) return;

    const script = "'" + scannerPath().replace(/'/g, "'\\''") + "'";
    const command = 'if [ -n "$HC_TERMINAL_ID" ] && [ -r ' + script + ' ]; then exec python3 -I -B ' + script + ' --gemini-start; fi';
    const hook = { name: GEMINI_HOOK, type: "command", command, timeout: 2000 };
    config.hooks = { ...hooks, SessionStart: [...start, { hooks: [hook] }] };
    await writeTextFile(path, JSON.stringify(config, null, 2) + "\n", raw);
  } catch {
    // Leave missing, concurrently changed or non-JSON user settings alone.
  }
}

export class SessionHistory {
  constructor(search) {
    this.provider = "all";
    this.result = null;
    this.folded = new Set();
    // local patch: the whole panel folds to its title row (like a machine line).
    this.collapsed = localStorage.getItem("pixel-hq.sessions.collapsed") === "1";
    this.opening = new Map();
    this.pending = false;
    this.requestKey = null;
    this.lastScan = 0;
    if (search) this.search = search;
    else {
      this.search = InputState.new({ placeholder: "查找会话" });
      this.search.on("change", (_event, cx) => cx.notify());
    }
  }

  refresh(cx, periodic = false, request = sessionContext()) {
    if (!request || this.pending || (periodic && window()?.visible === false)) return;
    const key = JSON.stringify(request);
    if (this.requestKey === key && (!periodic || Date.now() - this.lastScan < 12000)) return;
    this.requestKey = key;
    this.lastScan = Date.now();
    this.pending = true;

    cx.spawn(async (cx) => {
      const currentKey = () => JSON.stringify(sessionContext());
      let changed = false;
      try {
        const live = (await Promise.all(request.candidates.map(liveDetails))).filter(Boolean);
        const args = { folders: request.folders, focused: request.focused, live };
        const result = await runPython(["-B", scannerPath(), JSON.stringify(args)], { timeout: 7500 });
        if (result.code !== 0) throw new Error("Could not load saved sessions");
        const rows = JSON.parse(result.stdout);
        if (currentKey() !== key) return;

        const snapshot = JSON.stringify(rows);
        changed = this.result?.scope !== request.scope || this.result?.snapshot !== snapshot;
        this.result = { scope: request.scope, snapshot, rows };
        const active = new Set(rows.flatMap(liveKeys));
        for (const id of active) if (this.opening.delete(id)) changed = true;
      } catch {
        // Keep the last successful snapshot. render() checks its project scope.
      } finally {
        this.pending = false;
        for (const [id, started] of this.opening) {
          if (Date.now() - started > 18000) {
            this.opening.delete(id);
            changed = true;
          }
        }
        if (changed || currentKey() !== key) cx.notify();
      }
    });
  }

  async open(row, cx) {
    const request = sessionContext();
    if (!request || this.opening.has(row.id)) return;
    if (row.provider !== "gemini" && row.terminal && isLive(row.terminal)) {
      run("agent.focus", { terminal: row.terminal });
      return;
    }
    if ((!row.available && !row.terminal) || !row.cliId) return;

    const started = Date.now();
    this.opening.set(row.id, started);
    cx.notify();
    let launched = false;
    try {
      let argv = [row.provider, "--resume", row.cliId];
      if (row.provider === "codex") {
        const launcher = (await knownAgents()).find((agent) => agent.key === "codex")?.run;
        if (!launcher?.length) throw new Error("Herdr's Codex launcher is unavailable");
        argv = [...launcher, "resume", row.cliId];
      } else if (row.provider === "pi") {
        argv = [row.piCommand === "omp" ? "omp" : "pi", "--session", row.sessionPath];
      } else if (row.provider === "opencode") {
        argv = ["opencode", "--session", row.cliId];
      } else if (row.provider === "mcode") {
        argv = ["mcode", "--session", row.cliId];
      } else if (row.provider === "qwen") {
        argv = ["qwen", "--resume", row.cliId];
      } else if (row.provider === "gemini") {
        const live = await findLiveGemini(row, request);
        if (sessionContext()?.scope !== request.scope) return;
        if (live.terminal && isLive(live.terminal)) {
          run("agent.focus", { terminal: live.terminal });
          return;
        }
        if (live.uncertain) {
          notify({ title: TITLE, body: "此项目中的一个 Gemini 终端没有会话 ID。请在启用 Pixel HQ SessionStart 钩子后重启它。" });
          return;
        }
        if (row.geminiSandbox === "sandbox-exec") argv = ["env", "GEMINI_SANDBOX=sandbox-exec", ...argv];
      }
      if (!row.available || this.opening.get(row.id) !== started || sessionContext()?.scope !== request.scope) return;
      run("tab.new", { space: request.space, name: row.title, folder: row.folder, argv });
      launched = true;
    } catch {
      notify({ title: TITLE, body: "无法打开这个会话。", level: "error" });
    } finally {
      if (!launched && this.opening.get(row.id) === started) {
        this.opening.delete(row.id);
        cx.notify();
      }
    }
  }

  rows(row, depth, t, searching) {
    const folded = !searching && this.folded.has(row.id);
    const opening = this.opening.has(row.id);
    const available = Boolean(row.terminal || row.available);
    const line = h_flex().id("session-" + row.id).h(ROW).pl(5 + Math.min(depth, 4) * 12).pr(6)
      .gap(3).items_center().flex_none()
      .when(row.active, (el) => el.bg(t.raised));
    if (row.children.length) {
      line.child(div().id("session-fold-" + row.id).w(16).h(20).flex().items_center().justify_center()
        .flex_none().text_color(t.muted)
        .when(!searching, (el) => el.cursor_pointer()
          .tooltip(folded ? "显示子会话" : "隐藏子会话")
          .on_click((_event, cx) => {
            if (folded) this.folded.delete(row.id);
            else this.folded.add(row.id);
            cx.notify();
          }))
        .child(folded ? "▸" : "▾"));
    } else {
      line.child(div().w(16).h(20).flex().items_center().justify_center().flex_none()
        .when(depth > 0, (el) => el.child(div().w(8).h(9).mb(5).border_l(1).border_b(1).border_color(t.border))));
    }

    const label = opening ? "正在打开 " + row.title : row.title;
    const tip = [row.title, row.folder];
    if (!available) tip.push("保存的会话记录或工作树不可用");
    line.child(h_flex().id("session-open-" + row.id).flex_1().min_w(0).h_full().gap(5).items_center()
      .tooltip(tip.join(" · "))
      .when(available && !opening, (el) => el.hover((s) => s.bg(t.hover)).cursor_pointer()
        .on_click((_event, cx) => this.open(row, cx)))
      .child(div().w(48).flex_none().text_size(9)
        .font_family("JetBrains Mono").text_color(t.accent).child(PROVIDERS[row.provider]))
      .child(div().flex_1().min_w(0).truncate().text_size(12)
        .text_color(available && !opening ? t.foreground : t.muted).child(label))
      .when(Boolean(row.terminal), (el) => el.child(div().w(5).h(5).bg(t.accent).flex_none()))
      .when(Boolean(row.updated), (el) => el.child(div().flex_none().text_size(9.5).font_family("JetBrains Mono").text_color(t.dim).child(timeAgo(row.updated)))));

    // One click turns the session into a chat (a live TUI: herdr-chat takes it over; a
    // saved one: a chat resumes its session file).
    if (CHAT_PROVIDERS.has(row.provider) && row.cliId && (row.terminal || row.available)) {
      line.child(div().id("session-chat-" + row.id).w(18).h(18).flex().items_center().justify_center()
        .flex_none().rounded(3).cursor_pointer().tooltip("转成 Chat…")
        .hover((s) => s.bg(t.raised))
        .on_click((_event, cx) => this.startChat(row, cx))
        .child(svg("mods/company-agents/chat.svg").size(11).text_color(t.dim)));
    }

    // A live session can be ended here; a saved one moves to the Trash.
    if (row.terminal) {
      line.child(div().id("session-kill-" + row.id).w(18).h(18).flex().items_center().justify_center()
        .flex_none().rounded(3).cursor_pointer().tooltip("结束会话…")
        .hover((s) => s.bg(t.raised))
        .on_click((_event, cx) => this.confirmKill(row, cx))
        .child(svg("mods/company-agents/x.svg").size(10).text_color(t.dim)));
    } else {
      line.child(div().id("session-delete-" + row.id).w(18).h(18).flex().items_center().justify_center()
        .flex_none().rounded(3).cursor_pointer().tooltip("删除会话…")
        .hover((s) => s.bg(t.raised))
        .on_click((_event, cx) => this.confirmDelete(row, cx))
        .child(svg("mods/company-agents/trash.svg").size(11).text_color(t.dim)));
    }

    return [line, ...(folded ? [] : row.children.flatMap((child) => this.rows(child, depth + 1, t, searching)))];
  }

  async startChat(row, cx) {
    if (!row || !CHAT_PROVIDERS.has(row.provider) || !row.cliId) return;
    if (row.terminal) {
      if (!isLive(row.terminal)) {
        notify({ title: TITLE, body: "这个会话已经结束。" });
        this.invalidate(cx);
        return;
      }
      // herdr-chat's Continue as chat: the TUI hands its session to a chat (idle/done only).
      run("new-chat.continue:" + row.terminal);
      return;
    }
    if (!row.available || !row.sessionFile) {
      notify({ title: TITLE, body: "这个会话的文件已不可用，无法转成 Chat。" });
      return;
    }
    run("tab.new", { name: row.title || row.provider, mod: "chat", props: {
      chat: chatId(), provider: row.provider, session: row.sessionFile, cwd: row.folder,
    } });
  }

  confirmKill(row, cx) {
    if (!row.terminal) return;
    const detail = row.title + " · " + row.folder + " — 将结束这个会话的终端及其子 Agent，终端里正在运行的任务会停止。";
    openOverlay({ mod: "confirm", kind: "dialog", width: 430, height: 200, props: {
      title: "结束这个会话？",
      detail,
      command: { name: "company-agents.killSession:" + row.id },
    } });
  }

  async killSession(rowId, cx) {
    const flat = (rows) => rows.flatMap((r) => [r, ...flat(r.children ?? [])]);
    const row = flat(this.result?.rows ?? []).find((r) => r.id === rowId);
    const address = row?.terminal;
    if (!address) {
      notify({ title: TITLE, body: "这个会话已经结束。" });
      this.invalidate(cx);
      return;
    }
    let result = null;
    try { result = await hc(["kill", address]); } catch { result = null; }
    if (result && result.code === 0) {
      notify({ title: TITLE, body: "已结束会话：" + (row.title || address) });
      this.invalidate(cx);
    } else {
      notify({ title: TITLE, body: "无法结束会话：" + (result?.stderr?.trim() || "终端可能已经退出。"), level: "error" });
    }
  }

  confirmDelete(row, cx) {
    if (row.terminal) return;
    const mcode = row.provider === "mcode";
    const detail = mcode
      ? "MiniMax Code 只能通过自己的会话浏览器删除会话。这里会在新标签页中打开它：在那边选择会话并按 Ctrl+D（归档）——随后运行时会更新其台账与文件。"
      : row.title + " · " + row.folder + " — 将把保存的会话记录移到废纸篓，之后将无法再恢复。";
    openOverlay({ mod: "confirm", kind: "dialog", width: 430, height: 200, props: {
      title: mcode ? "删除 MiniMax Code 会话？" : "删除这个会话？",
      detail,
      command: { name: "company-agents.deleteSession:" + row.id },
    } });
  }

  invalidate(cx) {
    this.result = null;
    this.requestKey = null;
    this.lastScan = 0;
    cx.notify();
  }

  providerButton(id, label, t) {
    const selected = id === this.provider;
    return div().id("session-provider-" + id).h(21).px(6).flex().items_center().flex_none()
      .font_family("JetBrains Mono").text_size(10).cursor_pointer()
      .text_color(selected ? t.accent : t.muted)
      .when(selected, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click((_event, cx) => {
        this.provider = id;
        cx.notify();
      }).child(label);
  }

  render(cx, t) {
    const request = sessionContext();
    if (!request) return null;
    this.refresh(cx, false, request);
    if (this.result?.scope !== request.scope || !this.result.rows.length) return null;

    const data = this.result.rows;
    const query = this.search.value().toLowerCase().trim();
    const filtered = this.provider === "all" ? data : data.filter((row) => row.provider === this.provider);
    const visible = query ? matchingTree(filtered, query) : filtered;
    const rows = visible.flatMap((row) => this.rows(row, 0, t, Boolean(query)));
    const empty = query ? "没有匹配的会话" : "此项目中没有 " + PROVIDERS[this.provider] + " 会话";

    return v_flex().id("saved-session-panel").mx(8).mt(8).flex_none()
      .child(h_flex().id("saved-session-head").h(24).px(6).gap(5).items_center().cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .tooltip(this.collapsed ? "展开全部会话" : "折叠全部会话")
        .on_click((_e, cx) => { this.collapsed = !this.collapsed; try { localStorage.setItem("pixel-hq.sessions.collapsed", this.collapsed ? "1" : "0"); } catch {} cx.notify(); })
        .child(svg(`mods/company-spaces/chevron-${this.collapsed ? "right" : "down"}.svg`).size(10).flex_none().text_color(t.dim))
        .child(div().flex_1().font_family("JetBrains Mono").font_bold().text_size(10).text_color(t.accent).child(TITLE))
        .child(div().flex_none().font_family("JetBrains Mono").text_size(9.5).text_color(t.dim).child(`${data.length} 条`)))
      .when(!this.collapsed, (el) => el
        .child(h_flex().flex_wrap().py(2).px(4).gap(3).flex_none().items_center().children(
          Object.entries(PROVIDERS).map(([id, label]) => this.providerButton(id, label, t))))
        .child(h_flex().h(27).px(6).items_center().flex_none()
          .child(div().w_full().h(23).px(6).border_1().border_color(t.border)
            .child(Input.new(this.search).h_full().text_size(11))))
        .when(rows.length > 0, (e) => e.child(v_flex().id("saved-session-rows").h(ROW * Math.min(MAX_ROWS, rows.length))
          .min_h(0).overflow_y_scrollbar().children(rows)))
        .when(rows.length === 0, (e) => e.child(
          div().h(ROW).px(6).flex().items_center().text_size(11).text_color(t.muted).child(empty))));
  }
}
