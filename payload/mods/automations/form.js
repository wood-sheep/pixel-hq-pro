// The form of an automation: a header, tabs (General, Agent, Prompt, Trigger, Scripts,
// Options), and a bottom bar with the error and the buttons. `v` is the View of main.js: it
// holds the draft (`v.draft`), the text fields (`v.f`, `v.prompt`) and the actions.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces } from "herdr";
import { nextTimes, scheduleError, whenText, DAY_NAMES } from "./schedule.js";
import { builtinCommand, headlessKey, isWin } from "./shell.js";
import * as U from "./ui.js";

export const TABS = [
  { key: "general", label: "General", icon: "settings" },
  { key: "agent", label: "智能体", icon: "bot" },
  { key: "prompt", label: "Prompt", icon: "message" },
  { key: "trigger", label: "Trigger", icon: "zap" },
  { key: "scripts", label: "Scripts", icon: "code" },
  { key: "options", label: "Options", icon: "sliders" },
];

const TRIGGER_CARDS = [
  { value: "manual", label: "手动", text: "仅通过“立即运行”触发。", iconName: "hand" },
  { value: "schedule", label: "定时", text: "在指定时间或每隔 N 分钟。", iconName: "clock" },
  { value: "agent", label: "智能体状态", text: "当智能体完成或需要你时。", iconName: "bot" },
  { value: "files", label: "文件", text: "文件夹中的文件发生变化。", iconName: "file" },
  { value: "git", label: "Git", text: "出现新的提交或分支。", iconName: "git" },
];

const VARIABLES = [
  ["pre", "前置脚本的输出"],
  ["check", "检查脚本的输出"],
  ["folder", "自动化所在的文件夹"],
  ["trigger", "触发本次运行的原因"],
  ["files", "发生变更的文件（文件触发）"],
  ["commit", "提交（git 触发）"],
  ["branch", "分支（git 触发）"],
  ["date", "运行日期与时间"],
  ["result_file", "智能体写入结果的位置"],
  ["run_dir", "本次运行的文件夹"],
];

/** The errors of a draft, by tab: { general: "...", ... }. */
export function errors(d) {
  const e = {};
  if (!d.name) e.general = "请填写名称。";
  else if (!d.folder) e.general = "请选择文件夹。";
  if (!String(d.prompt ?? "").trim()) e.prompt = "请填写提示词。";
  const tr = d.trigger;
  const t = tr.type === "schedule" ? scheduleError(tr.schedule)
    : tr.type === "agent" && !(tr.agent.statuses ?? []).length ? "请至少选择一个智能体状态。"
    : tr.type === "git" && !tr.git.commit && !tr.git.branch ? "请选择一个 git 事件。"
    : "";
  if (t) e.trigger = t;
  return e;
}

export function editView(v, t) {
  const d = v.draft;
  const f = v.f;
  const tab = v.tab ?? "general";
  const live = v.collect();
  const errs = v.showErrors ? errors(live) : {};
  const esc = (e, cx) => { if (e.key === "escape") { v.back(cx); cx.stop_propagation(); } };
  const fld = (state, w) => U.field(t, state, { w, onKey: esc });
  const set = (fn) => (val, cx) => v.set(cx, (x) => fn(x, val));
  const flip = (fn) => (cx) => v.set(cx, fn);

  let body;
  if (tab === "general") body = general(v, t, d, f, fld, errs);
  else if (tab === "agent") body = agent(v, t, d, f, fld, set, flip);
  else if (tab === "prompt") body = prompt(v, t, d, esc, flip, errs);
  else if (tab === "trigger") body = trigger(v, t, d, f, fld, set, flip, errs);
  else if (tab === "scripts") body = scripts(v, t, d, f, fld, esc, set);
  else body = options(t, d, set);

  const tabs = TABS.map((x) => ({ ...x, error: errs[x.key] }));
  const summary = [live.agent, live.mode === "interactive" ? "tab" : "headless", U.baseName(live.folder)].filter(Boolean).join("  ·  ");
  const back = U.iconButton(t, "au-back", "back", "返回（Esc）", (cx) => v.back(cx));
  const firstError = Object.values(errs)[0] ?? "";

  return v_flex().size_full().min_h(0)
    .child(h_flex().w_full().h(62).px(16).gap(12).items_center().flex_none()
      .child(back)
      .child(div().size(34).flex_none().rounded(9).flex().items_center().justify_center().bg(U.tint(t.accent, "1f"))
        .child(svg(U.icon("zap")).size(17).text_color(t.accent)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(15).font_semibold().truncate().child(live.name || (v.isNew ? "新建自动化" : "（未命名）")))
        .child(div().text_size(11.5).text_color(t.dim).truncate().child(summary || "请选择智能体和文件夹。")))
      .child(U.toggle(t, "au-enabled", d.enabled ? "Enabled" : "Off", d.enabled, flip((x) => { x.enabled = !x.enabled; })))
      .when(Boolean(U.closeX(t)), (e) => e.child(U.closeX(t))))
    .child(U.tabBar(t, tabs, tab, (k, cx) => { v.tab = k; cx.notify(); }))
    .child(v_flex().id(`au-form-${tab}`).flex_1().min_h(0).overflow_y_scrollbar().px(24).py(8).child(body))
    .child(h_flex().w_full().px(16).py(12).gap(8).items_center().flex_none().border_t(1).border_color(t.border).bg(t.surface)
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .when(Boolean(firstError), (el) => el
          .child(svg(U.icon("alert")).size(14).flex_none().text_color(t.blocked))
          .child(div().min_w(0).truncate().text_size(12).text_color(t.blocked).child(firstError))))
      .child(U.button(t, "au-cancel", "取消", (cx) => v.back(cx)))
      .child(U.button(t, "au-save", v.isNew ? "Create" : "保存", (cx) => v.save(cx), { kind: "primary", iconName: "check" })));
}

function general(v, t, d, f, fld, errs) {
  return v_flex().w_full()
    .child(U.formRow(t, "名称", "显示在列表、历史与通知中。", fld(f.name),
      { error: errs.general && !v.collect().name ? errs.general : null }))
    .child(U.formRow(t, "文件夹", "智能体与脚本在此运行。文件与 git 触发会监视它。",
      h_flex().gap(8).w_full().child(div().flex_1().min_w(0).child(fld(f.folder)))
        .child(U.button(t, "au-pick", "选择…", (cx) => v.pick(cx), { iconName: "folder" })),
      { error: errs.general && v.collect().name ? errs.general : null, last: true }));
}

function agent(v, t, d, f, fld, set, flip) {
  const installed = v.agentList.filter((a) => a.installed);
  const options = (installed.length ? installed : v.agentList).map((a) => ({ value: a.key, label: a.name }));
  if (!options.some((o) => o.value === d.agent)) options.push({ value: d.agent, label: d.agent });
  const known = v.agentList.find((a) => a.key === d.agent);
  const builtin = builtinCommand(headlessKey(known ?? { key: d.agent, run: [d.agent] }));
  const spaceOptions = [{ value: null, label: "文件夹所在的空间" }, ...spaces().slice(0, 8).map((s) => ({ value: s.id, label: s.name }))];
  const headless = d.mode !== "interactive";
  return v_flex().w_full()
    .child(U.formRow(t, "智能体", "来自 Herdr 已安装智能体的列表。", U.chips(t, "au-ag", options, d.agent, set((x, val) => { x.agent = val; }))))
    .child(U.formRow(t, "模式", headless ? "无标签页。智能体在后台运行，输出进入历史。" : "带智能体的标签页。你可以跟进工作并协助智能体。",
      U.segmented(t, "au-mode", [{ value: "headless", label: "Headless" }, { value: "interactive", label: "标签页" }], d.mode, set((x, val) => { x.mode = val; }))))
    .when(headless, (el) => el.child(U.formRow(t, "命令", "使用 {prompt}、{prompt_file} 和 {run_dir}。",
      v_flex().gap(6).w_full().child(fld(f.command))
        .child(div().text_size(11.2).text_color(t.dim).child(builtin ? `留空：${builtin}` : "该智能体没有内置命令：请自行编写。")))))
    .when(!headless, (el) => el
      .child(U.formRow(t, "空间", "如果没有能在该文件夹工作的空间，运行会打开一个新空间。", U.chips(t, "au-sp", spaceOptions, d.space ?? null, set((x, val) => { x.space = val; }))))
      .child(U.formRow(t, "结束时的标签页", "成功时关闭：智能体完成且后置脚本通过。",
        U.segmented(t, "au-te", [{ value: "keep", label: "保留" }, { value: "close-ok", label: "成功时关闭" }, { value: "close", label: "关闭" }], d.tabEnd, set((x, val) => { x.tabEnd = val; })))))
    .child(U.formRow(t, "更多参数", "附加到智能体命令。无头智能体无法请求权限：请在此授予它所需内容。", fld(f.args)))
    .child(U.formRow(t, "超时", headless ? "超过此时间智能体被停止，运行记为“超时”。" : "超过此时间运行记为“超时”。标签页保持打开。",
      h_flex().gap(8).items_center().child(fld(f.timeout, 80)).child(div().text_size(12).text_color(t.muted).child("minutes")), { last: true }));
}

function prompt(v, t, d, esc, flip, errs) {
  const insert = (name) => (cx) => { v.prompt.replace(`{${name}}`); v.prompt.focus(); cx.notify(); };
  return v_flex().w_full().gap(14).py(14)
    .child(v_flex().gap(4)
      .child(div().text_size(12.5).font_medium().child("发给智能体的第一条消息"))
      .child(div().text_size(11.2).text_color(t.dim).child("让智能体把结果写入 {result_file}：后置脚本会读取它。")))
    .child(U.area(t, v.prompt, esc))
    .when(Boolean(errs.prompt), (el) => el.child(h_flex().gap(5).items_center().text_size(11.2).text_color(t.blocked)
      .child(svg(U.icon("alert")).size(12).text_color(t.blocked)).child(errs.prompt)))
    .child(v_flex().gap(8)
      .child(div().text_size(11.5).font_medium().text_color(t.muted).child("变量（点击插入）"))
      .child(h_flex().flex_wrap().gap(6).children(VARIABLES.map(([name, tip], i) => U.token(t, `au-var-${i}`, `{${name}}`, tip, insert(name))))))
    .child(div().pt(6).border_t(1).border_color(t.border)
      .child(div().pt(12).child(U.toggle(t, "au-req", "要求结果：没有结果文件则运行失败", d.requireResult, flip((x) => { x.requireResult = !x.requireResult; })))));
}

function trigger(v, t, d, f, fld, set, flip, errs) {
  const tr = d.trigger;
  // items_stretch: the cards get the height of the tallest one, with their content at the top.
  const cards = h_flex().w_full().gap(8).flex_wrap().items_stretch().py(14)
    .children(TRIGGER_CARDS.map((c, i) => U.choiceCard(t, `au-tc-${i}`, c, tr.type === c.value, (cx) => v.set(cx, (x) => { x.trigger.type = c.value; }))));
  let rows;
  if (tr.type === "schedule") {
    const sc = tr.schedule;
    const live = v.collect().trigger.schedule;
    const err = scheduleError(live);
    const times = err ? [] : nextTimes(live, 3, Date.now());
    const preview = err
      ? h_flex().gap(5).items_center().text_size(11.5).text_color(t.blocked).child(svg(U.icon("alert")).size(12).text_color(t.blocked)).child(err)
      : h_flex().gap(6).flex_wrap().items_center()
        .child(div().text_size(11.5).text_color(t.dim).child("下次："))
        .children(times.map((x) => div().h(22).px(8).flex().items_center().rounded(6).bg(t.raised).border_1().border_color(t.border).text_size(11.5).child(whenText(x))));
    rows = v_flex().w_full()
      .child(U.formRow(t, "重复", null, U.segmented(t, "au-sk", [{ value: "interval", label: "每隔 N 分钟" }, { value: "daily", label: "每天" }, { value: "weekdays", label: "每周的某些天" }, { value: "cron", label: "Cron" }], sc.kind, set((x, val) => { x.trigger.schedule.kind = val; }))))
      .when(sc.kind === "interval", (el) => el.child(U.formRow(t, "每隔", "从上次运行开始计时。", h_flex().gap(8).items_center().child(fld(f.minutes, 80)).child(div().text_size(12).text_color(t.muted).child("分钟")))))
      .when(sc.kind === "daily" || sc.kind === "weekdays", (el) => el.child(U.formRow(t, "时间", "本地时间，HH:MM。", fld(f.time, 100))))
      .when(sc.kind === "weekdays", (el) => el.child(U.formRow(t, "星期", null, U.chips(t, "au-days", DAY_NAMES.map((n, i) => ({ value: i, label: n })), sc.days, set((x, val) => {
        const days = new Set(x.trigger.schedule.days ?? []);
        if (days.has(val)) days.delete(val); else days.add(val);
        x.trigger.schedule.days = [...days].sort();
      }), { multi: true }))))
      .when(sc.kind === "cron", (el) => el.child(U.formRow(t, "Cron", "分 时 日 月 星期。示例：0 9 * * 1-5", fld(f.cron))))
      .child(U.formRow(t, "触发时间", null, preview))
      .child(U.formRow(t, "补跑", "若到期时 Herdr 已关闭，则在下次打开时补跑 1 次，否则跳过错过的时段。",
        U.toggle(t, "au-catch", d.catchUp ? "开" : "关", d.catchUp, flip((x) => { x.catchUp = !x.catchUp; })), { last: true }));
  } else if (tr.type === "agent") {
    rows = v_flex().w_full()
      .child(U.formRow(t, "状态", "由自动化启动的智能体不会触发该触发器。", U.chips(t, "au-as", [{ value: "done", label: "完成" }, { value: "blocked", label: "需要你" }], tr.agent.statuses, set((x, val) => {
        const s = new Set(x.trigger.agent.statuses ?? []);
        if (s.has(val)) s.delete(val); else s.add(val);
        x.trigger.agent.statuses = [...s];
      }), { multi: true }), { error: errs.trigger }))
      .child(U.formRow(t, "Where", null, U.segmented(t, "au-any", [{ value: false, label: "在文件夹内" }, { value: true, label: "任意文件夹" }], !!tr.agent.anyFolder, set((x, val) => { x.trigger.agent.anyFolder = val; }))))
      .child(U.formRow(t, "智能体应用", "可选。应用名的一部分，例如 claude 或 codex。", fld(f.app, 240), { last: true }));
  } else if (tr.type === "files") {
    rows = v_flex().w_full()
      .child(U.formRow(t, "文件", "可选 glob 模式，用逗号分隔。留空：所有文件。", fld(f.glob)))
      .child(U.formRow(t, "方式", null, div().text_size(11.5).text_color(t.dim).child("连续 5 秒无变化后开始运行。.git 内的变化、本自动化运行期间及之后 10 秒内的变化会被忽略。"), { last: true }));
  } else if (tr.type === "git") {
    rows = v_flex().w_full()
      .child(U.formRow(t, "事件", "每 30 秒检查一次。", h_flex().gap(20)
        .child(U.toggle(t, "au-gc", "新提交", tr.git.commit, flip((x) => { x.trigger.git.commit = !x.trigger.git.commit; })))
        .child(U.toggle(t, "au-gb", "分支变化", tr.git.branch, flip((x) => { x.trigger.git.branch = !x.trigger.git.branch; }))), { error: errs.trigger, last: true }));
  } else {
    rows = div().py(14).text_size(12).text_color(t.dim).child("此自动化仅在你点击“立即运行”时运行，或通过 herdr-app do automations.run-<id> 运行。");
  }
  return v_flex().w_full().child(cards).child(div().w_full().border_t(1).border_color(t.border)).child(rows);
}

const SCRIPT_KINDS = [
  { value: "none", label: "None" },
  { value: "file", label: "脚本文件", tip: "脚本文件的路径，相对于自动化文件夹。" },
  { value: "inline", label: "内联脚本", tip: "直接写在这里的命令，一行或多行。" },
];

function scripts(v, t, d, f, fld, esc, set) {
  const shell = isWin() ? "PowerShell" : "Bash";
  const cmd = (k) => {
    const kind = d[k].kind;
    const sf = v.scriptFields[k];
    const timeout = h_flex().gap(6).items_center().flex_none()
      .child(div().text_size(11.5).text_color(t.muted).child("Timeout"))
      .child(fld(f[`${k}T`], 56)).child(div().text_size(11.5).text_color(t.muted).child("s"));
    const kinds = h_flex().w_full().gap(12).items_center().flex_wrap()
      .child(U.segmented(t, `au-sk-${k}`, SCRIPT_KINDS, kind, set((x, val) => { x[k].kind = val; })))
      .when(kind !== "none", (el) => el.child(div().flex_1()).child(timeout));
    const hint = (text) => div().text_size(11).text_color(t.dim).child(text);
    return v_flex().gap(8).w_full()
      .child(kinds)
      .when(kind === "file", (el) => el
        .child(h_flex().gap(8).w_full()
          .child(div().flex_1().min_w(0).child(fld(sf.file)))
          .child(U.button(t, `au-pick-${k}`, "选择…", (cx) => v.pickScript(k, cx), { iconName: "file" })))
        .child(hint(".ps1 用 PowerShell 运行，.sh 用 bash，.py 用 python，.js 用 node。相对路径以自动化文件夹为起点。")))
      .when(kind === "inline", (el) => el
        .child(U.area(t, sf.inline, esc).font_family(U.mono()))
        .child(hint(`${shell} 命令，一行或多行。它们在自动化文件夹中运行。`)));
  };
  const on = (k) => d[k].kind !== "none";
  // Elements are single-use: a new arrow each time.
  const arrow = () => h_flex().w_full().pl(21).h(18).items_center().child(svg(U.icon("arrow-down")).size(12).text_color(t.dim));
  const agentStep = h_flex().w_full().gap(14).items_center().px(14).py(10).rounded(10).border_1().border_color(t.border).bg(U.tint(t.accent, "10"))
    .child(div().size(26).flex_none().rounded(13).flex().items_center().justify_center().bg(U.tint(t.accent, "26"))
      .child(svg(U.icon("bot")).size(14).text_color(t.accent)))
    .child(div().text_size(12.5).font_semibold().child("智能体运行提示词"));
  return v_flex().w_full().gap(0).py(14)
    .child(div().pb(12).text_size(11.5).text_color(t.dim).child("每一步选择脚本文件或编写内联脚本。超时以秒为单位（最大 600）。脚本通过 HERDR_AUTO_* 环境变量获取这些变量。"))
    .child(U.stepCard(t, 1, "检查", "退出码 0 则运行。其它退出码跳过运行，输出作为原因。", cmd("check"), on("check")))
    .child(arrow())
    .child(U.stepCard(t, 2, "前置脚本", "它的输出进入 {pre}。失败会取消本次运行。", cmd("pre"), on("pre")))
    .child(arrow())
    .child(agentStep)
    .child(arrow())
    .child(U.stepCard(t, 3, "后置脚本", "接收 HERDR_AUTO_STATUS、HERDR_AUTO_RESULT、HERDR_AUTO_RESULT_FILE 与 HERDR_AUTO_OUTPUT_FILE。失败会使运行标记为失败。", cmd("post"), on("post")));
}

function options(t, d, set) {
  return v_flex().w_full()
    .child(U.formRow(t, "运行期间", "当触发器触发但上次运行尚未结束时会发生什么。",
      U.segmented(t, "au-ov", [{ value: "skip", label: "跳过" }, { value: "queue", label: "排队 1" }, { value: "parallel", label: "并行运行" }], d.overlap, set((x, val) => { x.overlap = val; }))))
    .child(U.formRow(t, "通知", "失败通知也包括需要你的智能体。",
      U.segmented(t, "au-nt", [{ value: "failures", label: "仅失败" }, { value: "skips", label: "失败与跳过" }, { value: "all", label: "全部" }, { value: "never", label: "从不" }], d.notify, set((x, val) => { x.notify = val; })), { last: true }));
}
