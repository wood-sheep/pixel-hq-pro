// Dispatch: the lower half of Pixel HQ's right column (Files / Changes / Search stay above).
//
//   ┌ DISPATCH ──────────────── 1 NEEDS YOU · 1 STALLED ┐
//   │ [mic] say or type a task…              [DISPATCH] │   voice first: talk, it's sent
//   │ → CLAUDE CODE · here: ~/code/app · [SUB-AGENTS]   │
//   ├ STUCK ────────────────────────────────────────────┤   who's stuck, and why, first
//   │ (pet) auth-fix · Claude Code          JUMP EXPLAIN │
//   │       Wants your OK: Do you want to proceed?      │
//   │       [1 Yes] [2 Yes, always] [3 No]              │
//   ├ DISPATCHED ───────────────────────────────────────┤   what you sent from here
//   │ (pet) Add dark mode toggle · typing · 4m           │
//   └───────────────────────────────────────────────────┘
//
// Speaking: the mic runs dictate (Apple speech recognition, on this Mac when it can); when you stop
// talking it reads the command ("do this in a codex session: …"), shows where it's going, and sends
// it after 4 s unless you press CANCEL. Typing: Enter sends at once.
// Sending: a new tab in the space you're in, the harness started with Herdr's launcher and the task as
// its first message; "sub-agents" adds a note asking it to fan out with `hc run`.
// Stuck: agents Herdr marks as needing you, plus agents whose screen hasn't changed for 4 minutes while
// "working". The reason is read from their screen here (no model); EXPLAIN asks Claude Haiku for one
// sentence, only when you press it. The number buttons press that key in the agent's terminal.
// Quiet by design: no toasts, no sounds, nothing moves unless something changed.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, terminals, panes, focused, spaces, knownAgents, run, hc, exec, appHome, home, checking, writeTextFile, readTextFile, nextCommand, shared, setShared, layout } from "herdr";
import { parseCommand, subagentNote, whyStuck } from "./brain.js";
import { duckMood, duckWidth, speciesOf } from "./duck.js";

const MONO = "JetBrains Mono";
const C = { canvas: "#11111b", chrome: "#181825", bg: "#1e1e2e", surface: "#262637", raised: "#313244", line: "#45475a",
  text: "#cdd6f4", dim: "#a6adc8", faint: "#6c7086", work: "#89b4fa", needs: "#f38ba8", done: "#a6e3a1", warn: "#f9e2af", mauve: "#cba6f7", peach: "#fab387" };
const STALL_MS = 4 * 60 * 1000;
const SEND_AFTER = 4;

const notch = (c, [l, r, t, b]) => [
  div().absolute().left(l + 2).right(r + 2).top(t).bottom(b).bg(c),
  div().absolute().left(l).right(r).top(t + 2).bottom(b + 2).bg(c),
];
const box = (frame, fill, shadow) => [...notch(shadow, [2, 0, 2, 0]), ...notch(frame, [0, 2, 0, 2]), ...notch(fill, [2, 4, 2, 4])];
const mono = (size, color, bold = false) => { const d = div().font_family(MONO).text_size(size).text_color(color); return bold ? d.font_bold() : d; };
const lamp = (c) => div().size(6).flex_none().bg(c);
// A 7×10 pixel microphone.
const mic = (s, c) => div().relative().w(7 * s).h(10 * s).flex_none().children([
  [2, 0, 3, 6], [1, 1, 5, 4], [0, 4, 1, 2], [6, 4, 1, 2], [1, 6, 5, 1], [3, 7, 1, 2], [1, 9, 5, 1],
].map(([x, y, w, h]) => div().absolute().left(x * s).top(y * s).w(w * s).h(h * s).bg(c)));
const ago = (ms) => { const m = Math.floor(ms / 60000); return m < 1 ? "刚刚" : m < 60 ? `${m}分` : `${Math.floor(m / 60)}时`; };
const short = (s, n = 60) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
// Voice lives in the Voice mod; these read and set what it shares.
const VPREFS = { on: true, answerStuck: true, speakBack: false, autoSend: false };
const vprefs = () => ({ ...VPREFS, ...(shared("voice.prefs") ?? {}) });
const vstate = () => shared("voice.state") ?? {};
const setVPref = (k, v) => setShared("voice.prefs", { ...vprefs(), [k]: v });
const showPanel = () => { try { if (JSON.stringify(layout() ?? {}).includes('"id":"panel"')) showPanel(); } catch {} };
const tilde = (p) => (p && p.startsWith(home()) ? "~" + p.slice(home().length) : p ?? "");

export default class Dispatch extends View {
  init(_p, cx) {
    this.input = InputState.new({ placeholder: "说出或输入任务：\"在 codex 会话中，为解析器补充测试\"" });
    this.input.on("change", (_e, cx) => { this.draft = this.input.value(); this.preview = this.draft.trim() ? parseCommand(this.draft, this.defaultHarness()) : null; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.send(cx));
    this.subagents = false;
    this.countdown = null;
    this.note = "";
    this.stuck = new Map();       // address → { kind, reason, options, at, explain? }
    this.seen = new Map();        // address → { hash, at } for stall detection
    try { this.tasks = JSON.parse(localStorage.getItem("dispatch.tasks") ?? "[]"); } catch { this.tasks = []; }
    if (checking()) return;
    cx.spawn(async (cx) => { try { this.known = await knownAgents(); } catch { this.known = []; } cx.notify(); });
    // "dispatch.listen": say a task. (⌘⇧J is Voice's: it routes to the focused agent, a stuck one, or here.)
    this.inboxAt = shared("dispatch.inbox")?.at ?? 0;
    cx.timer.every(400, (cx) => this.checkInbox(cx));
    cx.spawn(async (cx) => { for (;;) { const c = await nextCommand();
      if (c === "listen") { showPanel(); this.listen(cx); }
      if (c === "focus") { showPanel(); this.input.focus(); }
      cx.notify(); } });
    this.scan(cx);
    cx.timer.every(15_000, (cx) => this.scan(cx));
    cx.timer.every(30_000, (cx) => cx.notify()); // ages
  }

  // Typing in this panel focuses it (no cwd), so remember the last terminal's folder in this space.
  here(f = focused(), space = spaces().find((s) => s.id === f?.space)) {
    if (f?.cwd) this.lastCwd = { space: f.space, cwd: f.cwd };
    if (this.lastCwd && this.lastCwd.space === f?.space) return this.lastCwd.cwd;
    const p = panes().find((x) => x.tab === f?.tab && x.cwd);
    return p?.cwd ?? space?.folder ?? undefined;
  }

  defaultHarness() { return localStorage.getItem("dispatch.harness") ?? "claude"; }
  save() { localStorage.setItem("dispatch.tasks", JSON.stringify(this.tasks.slice(0, 30))); }

  // ── Who's stuck, and why ───────────────────────────────────────────────────────────────────
  scan(cx) {
    cx.spawn(async (cx) => {
      const now = Date.now();
      const list = agents();
      const live = new Set(list.map((a) => a.address));
      for (const [k, v] of [...this.stuck.entries()]) if (!live.has(k) && !v.early) this.stuck.delete(k);
      for (const a of list) {
        const blocked = a.status === "blocked";
        if (!blocked && a.status !== "working") { this.stuck.delete(a.address); this.seen.delete(a.address); continue; }
        let screen = "";
        try { screen = (await hc(["read", a.address])).stdout ?? ""; } catch { continue; }
        const tail = screen.split("\n").slice(-60).join("\n");
        if (blocked) {
          const prev = this.stuck.get(a.address);
          const why = whyStuck(tail) ?? { kind: "waiting", reason: "等待你的回复。", options: [] };
          this.stuck.set(a.address, { ...why, at: prev?.at ?? now, explain: prev?.tail === why.tail ? prev.explain : null, stalled: false });
        } else {
          // Working but nothing on screen has changed for a while: stalled.
          const hash = tail.length + ":" + tail.slice(-400);
          const s = this.seen.get(a.address);
          if (!s || s.hash !== hash) { this.seen.set(a.address, { hash, at: now }); this.stuck.delete(a.address); }
          else if (now - s.at > STALL_MS) {
            const why = whyStuck(tail);
            this.stuck.set(a.address, { kind: "stalled", reason: `已 ${ago(now - s.at)} 无进展。${why?.reason ?? ""}`.trim(), options: why?.options ?? [], at: s.at, stalled: true, tail, explain: this.stuck.get(a.address)?.explain ?? null });
          }
        }
      }
      // Sent from here but not an agent yet (a shell prompt in the way, a failed start): read those too.
      await this.adopt();
      const agentSet = new Set(list.map((a) => a.address));
      const ts = new Map(terminals().map((x) => [x.address, x]));
      for (const t of this.tasks) {
        if (!t.terminal || agentSet.has(t.terminal) || ts.get(t.terminal)?.state !== "live") { if (t.terminal && !agentSet.has(t.terminal)) this.stuck.delete(t.terminal); continue; }
        if (now - t.at < 12_000) continue;
        let screen = "";
        try { screen = (await hc(["read", t.terminal])).stdout ?? ""; } catch { continue; }
        const why = whyStuck(screen.split("\n").slice(-30).join("\n"));
        const prev = this.stuck.get(t.terminal);
        this.stuck.set(t.terminal, { ...(why ?? { kind: "waiting", reason: "", options: [] }), reason: `${t.name} 尚未启动。${why?.reason ?? ""}`.trim(),
          at: prev?.at ?? now, stalled: false, early: true, explain: prev?.tail === why?.tail ? prev?.explain : null,
          who: { address: t.terminal, tab_name: t.task, program: { key: t.harness, name: t.name } } });
      }
      this.connect();
      cx.notify();
    });
  }

  // Tasks sent from here learn their terminal once it appears.
  async adopt() {
    if (!this.tasks.some((t) => !t.terminal)) return;
    let dirty = false, ts = [];
    try { const j = JSON.parse((await hc(["ls", "--json"])).stdout || "[]"); ts = Array.isArray(j) ? j : j.terminals ?? []; } catch { return; }
    for (const t of this.tasks) {
      if (t.terminal) continue;
      const key = (t.tab ?? `◆ ${short(t.task, 28)}`).replace(/…$/, "");
      const found = key && ts.find((x) => !this.tasks.some((o) => o.terminal === x.address) && x.state === "live"
        && typeof x.where === "string" && x.where.split(" / ").pop().replace(/…$/, "").startsWith(key.slice(0, 18)));
      if (found) { t.terminal = found.address; dirty = true; }
    }
    if (dirty) this.save();
  }

  // ── Sending a task ─────────────────────────────────────────────────────────────────────────
  send(cx, parsed) {
    const c = parsed ?? (this.draft?.trim() ? parseCommand(this.draft, this.defaultHarness()) : null);
    if (!c) return;
    const agent = (this.known ?? []).find((k) => k.key === c.harness);
    if (!agent?.installed) { this.note = `${agent?.name ?? c.harness} 尚未安装。换一个：说"在 claude 会话中……"。`; cx.notify(); return; }
    const f = focused();
    const space = spaces().find((s) => s.id === f?.space);
    const folder = this.here(f, space);
    const id = `d${Date.now().toString(36)}`;
    const task = c.task + (c.subagents || this.subagents ? subagentNote(c.count) : "");
    const name = `◆ ${short(c.task, 28)}`;
    run("tab.new", { space: space?.id, name, folder, argv: agent.run, task, focus: false });
    this.tasks.unshift({ id, at: Date.now(), harness: c.harness, name: agent.name, task: c.task, tab: name, folder, terminal: null });
    this.save();
    localStorage.setItem("dispatch.harness", c.harness);
    this.input.set_value(""); this.draft = ""; this.preview = null; this.countdown = null;
    this.note = `已发送给 ${agent.name}${c.subagents || this.subagents ? "（含子 Agent）" : ""}。`;
    cx.timer.after(6000, (cx) => { this.note = ""; cx.notify(); });
    cx.timer.after(2500, (cx) => cx.spawn(async (cx) => { await this.adopt(); cx.notify(); }));
    cx.notify();
  }

  // ── Voice (the Voice mod listens; tasks come back through "dispatch.inbox") ─────────────────
  get listening() { return Boolean(vstate().listening); }

  listen(cx) {
    if (!vprefs().on) { this.note = "语音已关闭。点击 VOICE 旁的方框开启。"; cx.notify(); return; }
    this.countdown = null;
    run(this.listening ? "voice.stop" : "voice.task");
    cx.notify();
  }

  checkInbox(cx) {
    const b = shared("dispatch.inbox");
    if (!b?.at || b.at <= this.inboxAt) return;
    this.inboxAt = b.at;
    const text = String(b.text ?? "").trim();
    if (!text) return;
    this.input.set_value(text); this.draft = text;
    this.preview = parseCommand(text, this.defaultHarness());
    this.note = "";
    this.startCountdown(cx);
    cx.notify();
  }

  // Which stuck agent your voice answers: the one you picked, else the one waiting longest.
  connect() {
    const ok = vprefs().on && vprefs().answerStuck;
    const cands = [...this.stuck.entries()].filter(([addr, s]) => !s.stalled && !s.early && agents().some((a) => a.address === addr && a.status === "blocked"))
      .sort((x, y) => x[1].at - y[1].at).map(([addr]) => addr);
    const conn = !ok ? null : this.pinned === "none" ? null : cands.includes(this.pinned) ? this.pinned : cands[0] ?? null;
    if ((vstate().connected ?? null) !== conn) setShared("voice.state", { ...vstate(), connected: conn });
  }

  async getWhisper(cx) {
    this.installing = true; this.note = "正在用 Homebrew 安装 whisper.cpp（约一两分钟）…"; cx.notify();
    const r = await exec("/bin/sh", ["-lc", "brew install whisper-cpp 2>&1 | tail -3"], { timeout: 600_000 }).catch((e) => ({ code: 1, stdout: String(e) }));
    this.installing = false;
    this.note = r.code === 0 ? "Whisper 已安装，语音将使用它。" : `Homebrew 安装失败：${r.stdout.trim().split("\n").pop()}`;
    run("voice.refresh");
    cx.notify();
  }

  startCountdown(cx) {
    this.countdown = SEND_AFTER;
    const tick = (cx) => {
      if (this.countdown === null) return;
      this.countdown -= 1;
      if (this.countdown <= 0) { this.countdown = null; this.send(cx, this.preview); return; }
      cx.notify();
      cx.timer.after(1000, tick);
    };
    cx.timer.after(1000, tick);
  }

  // ── Explaining a stuck agent (on request only) ────────────────────────────────────────────
  explain(addr, cx) {
    const s = this.stuck.get(addr);
    if (!s || s.explaining) return;
    s.explaining = true; cx.notify();
    cx.spawn(async (cx) => {
      const file = `${appHome()}/data/dispatch/screen.txt`;
      try {
        await exec("mkdir", ["-p", `${appHome()}/data/dispatch`]);
        const old = await readTextFile(file).catch(() => null);
        await writeTextFile(file, `This is the end of a coding agent's terminal. In one plain sentence, say why it is stuck or waiting and what it needs from me. No preamble.\n\n${String(s.tail ?? "").slice(-5000)}`, old);
        const r = await exec("sh", ["-lc", 'claude -p --model haiku "$(cat "$1")"', "sh", file], { timeout: 90_000 });
        s.explain = r.code === 0 ? r.stdout.trim().slice(0, 400) : `无法询问 Claude：${(r.stderr || "").trim().split("\n").pop()}`;
      } catch (e) { s.explain = `无法询问 Claude：${e?.message ?? e}`; }
      s.explaining = false;
      cx.notify();
    });
  }

  // ── Drawing ────────────────────────────────────────────────────────────────────────────────
  btn(id, label, onClick, { color, primary, tip } = {}) {
    const c = color ?? C.dim;
    let el = h_flex().id(id).relative().h(20).px(6).flex_none().items_center().cursor_pointer()
      .children(primary ? box(c, c, C.canvas) : notch(c + "22", [0, 0, 0, 0])).hover((s) => s.opacity(0.85))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(mono(9.5, primary ? C.canvas : c, true).relative().child(label));
    return tip ? el.tooltip(tip) : el;
  }

  section(label, right) {
    return h_flex().h(22).flex_none().px(10).gap(6).items_center().bg(C.chrome).border_t(1).border_color(C.raised)
      .child(mono(9, C.faint, true).child(label)).child(div().flex_1()).when(Boolean(right), (el) => el.child(right));
  }

  pet(key, status, size = 26) {
    const m = status === "blocked" ? "angry" : status === "working" ? "stab" : status === "done" ? "happy" : "content";
    return div().relative().w(duckWidth(size)).h(size).flex_none().overflow_hidden().child(duckMood(m, size, { species: speciesOf(key), still: true }));
  }

  // The voice section: on/off, what it heard and did, how it behaves.
  voiceRow() {
    const vp = vprefs(), vs = vstate();
    const toggle = (id, label, key, tip) => this.btn(id, `${vp[key] ? "■" : "□"} ${label}`, (cx) => { setVPref(key, !vp[key]); if (key === "answerStuck") this.connect(); cx.notify(); }, { color: vp[key] ? C.mauve : C.faint, tip });
    const engine = !vp.on ? "关闭" : vs.warming ? "加载 WHISPER" : vs.engine === "whisper" ? `WHISPER ${String(vs.model ?? "").toUpperCase()}` : "APPLE 语音";
    const said = vs.listening ? "正在听…" : vs.busy ? `听到："${short(vs.heard, 70)}"` : vs.note || (vs.heard ? `听到："${short(vs.heard, 70)}"` : "");
    return v_flex().relative().px(8).py(6).gap(5).children(notch(C.surface, [0, 0, 0, 0]))
      .child(h_flex().relative().gap(6).items_center()
        .child(div().relative().child(vs.listening ? mic(1, C.needs).loop("opacity", { from: 0.35, to: 1, period: 600, easing: "ease-in-out" }) : mic(1, vp.on ? C.dim : C.line)))
        .child(mono(9, vp.on ? C.text : C.faint, true).child("语音"))
        .child(mono(9, vp.on ? (vs.engine === "whisper" ? C.done : C.warn) : C.faint, true).flex_1().min_w(0).truncate().child(`${engine}${vp.on ? " · ⌘⇧J" : ""}`))
        .child(this.btn("v-power", vp.on ? "■ 开" : "□ 关", () => run("voice.toggle"), { color: vp.on ? C.done : C.faint, tip: vp.on ? "关闭语音：关闭麦克风并卸载 Whisper" : "开启语音" })))
      .when(vp.on, (el) => el.child(h_flex().relative().gap(4).flex_wrap()
        .child(toggle("v-stuck", "回答卡住", "answerStuck", "当 Agent 需要你时，你说的话会作为回答（yes、no、数字或文字）"))
        .child(toggle("v-speak", "语音回复", "speakBack", "朗读状态和确认信息（macOS say）"))
        .child(toggle("v-send", "自动发送", "autoSend", "把你说的话输入 Agent 后按 Enter（或以\"send it\"结尾）"))
        .when(vs.hasWhisper === false, (el) => el.child(this.btn("v-get", this.installing ? "安装中…" : "安装 WHISPER", (cx) => { if (!this.installing) cx.spawn(async (cx) => this.getWhisper(cx)); },
          { color: C.warn, tip: `用 Homebrew 安装 whisper.cpp（brew install whisper-cpp）。${vs.osw ? " 使用你的 OpenSuperWhisper 模型。" : ""}` })))))
      .when(vp.on && Boolean(said), (el) => el.child(mono(9.5, /Pressed nothing|didn't|isn't|Couldn't|not allowed/.test(said) ? C.needs : C.dim).relative().child(said)));
  }

  stuckRow(a, s) {
    const color = s.stalled ? C.warn : C.needs;
    const who = [a.tab_name && !/^\d+$/.test(a.tab_name) ? a.tab_name : null, a.program?.name].filter(Boolean).join(" · ") || a.address;
    return v_flex().id(`st-${a.address}`).relative().mx(8).my(4).px(8).py(6).gap(4).children(box(color + "88", C.surface, C.canvas))
      .child(h_flex().relative().gap(6).items_center()
        .child(this.pet(a.program?.key ?? a.app, "blocked", 22))
        .child(mono(10.5, C.text, true).flex_1().min_w(0).truncate().child(short(who, 34)))
        .child(mono(8.5, color, true).flex_none().child(s.stalled ? "停滞" : s.early ? "未启动" : "需要你"))
        .child(mono(8.5, C.faint).flex_none().child(ago(Date.now() - s.at))))
      .child(mono(10, C.text).relative().child(s.reason))
      .when(vprefs().on && vprefs().answerStuck && !s.stalled && !s.early, (el) => el.child(h_flex().relative().gap(6).items_center()
        .child(div().relative().child(mic(1, vstate().connected === a.address ? C.mauve : C.faint)))
        .child(vstate().connected === a.address
          ? mono(9, C.mauve, true).flex_1().min_w(0).child(`语音正在回答此 Agent · ⌘⇧J，然后说${s.options?.length ? "yes、no 或数字" : "你的回答"}`)
          : mono(9, C.faint).flex_1().min_w(0).child("语音正在回答另一个 Agent。"))
        .child(vstate().connected === a.address
          ? this.btn(`vd-${a.address}`, "断开", (cx) => { this.pinned = "none"; this.connect(); cx.notify(); }, { color: C.faint })
          : this.btn(`vc-${a.address}`, "连接", (cx) => { this.pinned = a.address; this.connect(); cx.notify(); }, { color: C.mauve, tip: "你下一句说的话会回答此 Agent" }))))
      .when(Boolean(s.explain), (el) => el.child(mono(10, C.mauve).relative().child(`↳ ${s.explain}`)))
      .child(h_flex().relative().gap(4).flex_wrap()
        .children((s.options ?? []).slice(0, 4).map((o) => this.btn(`op-${a.address}-${o.key}`, `${o.key} ${short(o.label, 18)}`,
          (cx) => { hc(["keys", a.address, ...(o.keys ?? [o.key])]).catch(() => {}); s.options = []; cx.timer.after(1500, (cx) => this.scan(cx)); cx.notify(); },
          { color: C.text, tip: `在 ${who} 中：${o.label}（按键 ${(o.keys ?? [o.key]).join(" ")}）` })))
        .child(div().flex_1())
        .child(this.btn(`jump-${a.address}`, "跳转", () => run(s.early ? "pane.focus" : "agent.focus", { terminal: a.address }), { color: C.work }))
        .child(this.btn(`ex-${a.address}`, s.explaining ? "…" : "解释", (cx) => this.explain(a.address, cx),
          { color: C.mauve, tip: "让 Claude Haiku 用一句话说明原因（会把该 Agent 屏幕末尾发给 Claude）" })));
  }

  taskRow(t, a) {
    const gone = t.terminal ? !this.liveTerms?.has(t.terminal) : Date.now() - t.at > 90_000;
    const st = a?.status ?? (gone ? "closed" : this.stuck.get(t.terminal)?.early ? "blocked" : t.terminal && Date.now() - t.at > 60_000 ? "idle" : "starting");
    const color = { working: C.work, blocked: C.needs, done: C.done, idle: C.faint, starting: C.warn, closed: C.faint }[st] ?? C.faint;
    const word = { working: "输入中", blocked: "需要你", done: "已交付", idle: "休息中", starting: "启动中", closed: "已关闭" }[st] ?? st.toUpperCase();
    return h_flex().id(`tk-${t.id}`).h(30).flex_none().px(10).gap(6).items_center().cursor_pointer().hover((s) => s.bg(C.surface))
      .on_click(() => { if (t.terminal) run(a ? "agent.focus" : "pane.focus", { terminal: t.terminal }); })
      .tooltip(`${t.name} · ${tilde(t.folder)}\n${t.task}`)
      .child(this.pet(t.harness, a?.status ?? "idle", 20))
      .child(mono(10, C.text).flex_1().min_w(0).truncate().child(t.task))
      .child(lamp(color)).child(mono(8.5, color, true).flex_none().child(word))
      .child(mono(8.5, C.faint).flex_none().child(ago(Date.now() - t.at)));
  }

  render() {
    const list = agents();
    const byAddr = new Map(list.map((a) => [a.address, a]));
    this.liveTerms = new Set(terminals().filter((x) => x.state !== "exited").map((x) => x.address));
    const stuck = [...this.stuck.entries()].map(([addr, s]) => [byAddr.get(addr) ?? s.who, s]).filter(([a]) => a)
      .sort((x, y) => Number(x[1].stalled) - Number(y[1].stalled) || x[1].at - y[1].at);
    const needs = stuck.filter(([, s]) => !s.stalled).length, stalled = stuck.length - needs;
    const p = this.preview;
    const target = p ? (this.known ?? []).find((k) => k.key === p.harness) : null;
    const f = focused();

    const head = h_flex().h(30).flex_none().px(10).gap(8).items_center().bg(C.chrome).border_b(1).border_color(C.raised)
      .child(div().relative().w(10).h(10).flex_none().children([div().absolute().left(0).top(4).w(10).h(2).bg(C.mauve), div().absolute().left(4).top(0).w(2).h(10).bg(C.mauve), div().absolute().left(6).top(2).w(2).h(2).bg(C.mauve), div().absolute().left(6).top(6).w(2).h(2).bg(C.mauve)]))
      .child(mono(10, C.text, true).child("派发"))
      .child(div().flex_1())
      .when(needs > 0, (el) => el.child(h_flex().gap(4).items_center().child(lamp(C.needs).loop("opacity", { from: 0.35, to: 1, period: 700, easing: "ease-in-out" })).child(mono(9, C.needs, true).child(`${needs} 个需要你`))))
      .when(stalled > 0, (el) => el.child(h_flex().gap(4).items_center().child(lamp(C.warn)).child(mono(9, C.warn, true).child(`${stalled} 个停滞`))))
      .when(!stuck.length, (el) => el.child(h_flex().gap(4).items_center().child(lamp(C.done)).child(mono(9, C.done, true).child("一切安静"))));

    const composer = v_flex().flex_none().px(8).py(8).gap(6)
      .child(h_flex().relative().h(34).px(4).gap(6).items_center().children(box(this.listening ? C.needs : C.line, C.bg, C.canvas))
        .child(h_flex().id("dp-mic").relative().size(26).flex_none().items_center().justify_center().cursor_pointer()
          .children(notch(this.listening ? C.needs + "33" : C.raised, [0, 0, 0, 0]))
          .tooltip(this.listening ? "正在听：停止说话，或点击停止" : "说话（⌘⇧J）：说出任务，停止说话后发送")
          .on_click((_e, cx) => this.listen(cx))
          .child(div().relative().child(this.listening ? mic(2, C.needs).loop("opacity", { from: 0.35, to: 1, period: 600, easing: "ease-in-out" }) : mic(2, C.dim))))
        .child(Input.new(this.input).relative().flex_1().h(26).text_size(11).text_color(C.text))
        .child(div().relative().child(this.btn("dp-send", "派发 ↵", (cx) => this.send(cx), { color: C.mauve, primary: Boolean(p) }))))
      .child(h_flex().gap(6).items_center().flex_wrap()
        .child(mono(9, C.faint, true).child("→"))
        .child(mono(9, target ? C.mauve : C.faint, true).child((target?.name ?? (p ? p.harness : (this.known ?? []).find((k) => k.key === this.defaultHarness())?.name ?? "Claude Code")).toUpperCase()))
        .child(mono(9, C.faint).truncate().max_w(160).child(`· ${tilde(this.here(f)) || "此空间"}`))
        .child(div().flex_1())
        .child(this.btn("dp-sub", (this.subagents || p?.subagents) ? "■ 子 Agent" : "□ 子 Agent", (cx) => { this.subagents = !this.subagents; cx.notify(); },
          { color: (this.subagents || p?.subagents) ? C.mauve : C.faint, tip: "让 Agent 把工作拆给子 Agent（hc run）；它们会在办公室显示为实习生" })))
      .when(this.countdown !== null && Boolean(p), (el) => el.child(h_flex().relative().px(8).py(5).gap(6).items_center().children(notch(C.mauve + "22", [0, 0, 0, 0]))
        .child(mono(10, C.text).relative().flex_1().min_w(0).child(`${target?.name ?? p.harness}: ${short(p.task, 90)}`))
        .child(mono(9, C.mauve, true).relative().flex_none().child(`${this.countdown} 秒后发送`))
        .child(div().relative().child(this.btn("dp-cancel", "取消", (cx) => { this.countdown = null; this.input.focus(); cx.notify(); }, { color: C.needs })))))
      .when(Boolean(this.note), (el) => el.child(mono(9.5, /isn't|didn't|Couldn't|not allowed|doesn't/.test(this.note) ? C.needs : C.dim).child(this.note)))
      .child(this.voiceRow());

    const mine = this.tasks.slice(0, 12);
    return v_flex().id("dispatch").size_full().min_h(0).bg(C.bg).border_t(2).border_color(C.raised)
      .child(head)
      .child(composer)
      .child(this.section("卡住", stuck.length ? mono(9, C.faint).child(`${stuck.length}`) : null))
      .child(v_flex().id("dp-scroll").flex_1().min_h(0).overflow_y_scrollbar().pb(6)
        .when(!stuck.length, (el) => el.child(h_flex().px(10).py(8).gap(8).items_center()
          .child(this.pet("claude", "idle", 22))
          .child(mono(10, C.faint).flex_1().min_w(0).child("没有卡住的 Agent。需要你或停止推进的 Agent 会显示在这里并说明原因。"))))
        .children(stuck.map(([a, s]) => this.stuckRow(a, s)))
        .child(this.section("已派发", mine.length ? this.btn("dp-clear", "清除已完成", (cx) => { this.tasks = this.tasks.filter((t) => t.terminal && this.liveTerms.has(t.terminal) && !["idle", "done"].includes(byAddr.get(t.terminal)?.status ?? "idle")); this.save(); cx.notify(); }, { color: C.faint }) : null))
        .when(!mine.length, (el) => el.child(mono(10, C.faint).px(10).py(8).child("从这里派发的任务会列在这里，并显示它们的进展。")))
        .children(mine.map((t) => this.taskRow(t, t.terminal ? byAddr.get(t.terminal) : null))));
  }
}
