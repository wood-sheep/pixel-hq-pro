# 更新日志

## 未发布（main）

- docs：按 v1.0.2 实机画面重新拍摄并替换 `docs/screenshots/` 三张界面截图：总览、Qwen Code 在 herdr-chat 中的完整两轮对话（Markdown 表格、Python 代码块、5 次工具调用的执行过程）、汉化外观设置；README 说明同步改为移除 AgentTrail 右栏后的全宽工作区

## v1.0.3 — 2027-01-01

- **Herdr Line（ccline）现在会为「添加的机器」上的空间采集上下文**：以前只要当前 space 属于远程机器（`space.machine` 非空）就直接跳过采集，只剩 Herdr 实时元数据。现在首次进入该空间时用 `hc file write` 把 `collector.py` 同步到那台机器的 `~/.herdr-line/collector.py`，之后通过 herdr 的 `exec(..., { on: machine })` 在那台机器上运行采集器（自动试 `python` / `python3` / `py`），把上下文用量、模型、缓存、成本并入 `ccline.snapshot`；机器没有 Python 时优雅退回 Herdr 元数据
- `collector.py` 输出强制 UTF-8（`sys.stdout.reconfigure`）：修复远程 Windows 控制台默认代码页导致中文会话标题乱码的问题（如「调研造梦西游开源资源」）

## v1.0.2 — 2026-12-29

- 从包里移除 **Agenttrail Map**（`mods/agenttrail`）：它的 `mod.json` 声明 `place: right`，Herdr 第一次见到就会在布局右侧自动加一栏；主题不需要它。安装脚本遇到旧版残留会把它挪进本次备份（`backups/pixel-hq-pro-<时间>/retired/agenttrail`），并用干净的 `pixel-hq-plus` 布局覆盖，右侧 Map 栏随之消失

## v1.0.1 — 2026-12-29

Windows 修复（含实机反馈）：

- **Herdr Line（ccline）MiniMax / Qwen 适配在 Windows 上不生效**：改为按平台自动选择 Python（Windows 试 `python` / `python3` / `py`，macOS/Linux 试 `python3` / `python`）并缓存成功的那一个；`collector.py` 在 Windows 用 PowerShell 的 `Win32_Process` 表代替 `ps` 做进程树（turn-lease / 父子进程匹配），SQLite 只读 URI 改用 `Path.as_uri()`，mcode 的 `workspace_dir` 按规范化路径比较，命令识别兼容 `\` 与 `.exe/.cmd/.ps1`
- **「全部会话」在 Windows 不显示**：去掉 macOS-only 的挂载门槛（`main.js` 的 `linkedSessions` 挂载与 `linked-sessions.js` 的 `sessionContext`），脚本调用统一走 `runPython`；`session-history.py` 删除会话的根目录按盘符处理、Qwen 项目 slug 大小写不敏感；Gemini 的 POSIX shell hook 在 Windows 跳过
- Windows 安装支持（Git Bash）：自动发现默认安装目录下的 `herdr-app` / `hc` / `herdr-chat`，优先使用可用的 `python` 避开 Microsoft Store 的 `python3` 占位程序，并调用 `install-autostart.ps1` 安装/重启 `HerdrChineseWatcher` 汉化守护（重装不重复驻留）
- AgentTrail：按实际渲染主题的 `canvas` 亮度选择深/浅色板，不再使用仅代表系统外观的 `settings().dark`，修复 Windows 浅色模式下 Pixel HQ 深色主题里的 Map 整块变白（Agenttrail Map 仍保留在包里；它因 `mod.json` 的 `place: right` 会在安装后自动出现在右侧，不需要就把 `mods/agenttrail` 删掉或隐藏该栏）
- README 增加 Windows 安装注意事项：Git Bash 入口、Python/Node、Chat 路径、汉化守护日志、首次启动 `*-edited` 行为及深色主题外观设置
- README 新增「界面截图」：Pixel HQ Plus 总览、Qwen Code 在 herdr-chat 中的真实对话（Markdown 表格、代码块、执行过程胶囊）、中文外观设置页，截图资源位于 `docs/screenshots/`

## v1.0.0 — 2026-12-29

首个打包版本：

- 打包 Pixel HQ 改造主题：`pixel-hq-plus` 布局 + `pixel-hq-plus` / `pixel-hq` 主题，`company-*` 系列 mod（工程楼层、空间、用量、品牌、标签页等）+ 池塘角色（`pond-agents.json`、`pond-figures`）
- 打包 80 个 mod：Herdr Line 状态栏（`ccline`，含 Qwen Code / MiniMax Code 适配）、Chat 系列、AgentFlow 工作台，以及文件/编辑/搜索/差异/自动化/用量等
- Chat（herdr-chat 0.8.0）运行时与本地定制：长思考/工具输出折叠、阅读列居中、轮次分隔线与消息头、执行过程胶囊、自绘表格（行 hover + 复制按钮）、圆形回底部按钮
- 界面汉化层（herdr-app-zh）：词典替换 + macOS launchd 守护
- 一键安装脚本（`install.sh` / `bootstrap.sh`）：备份、装 mods/主题/布局/角色、装 Chat、装汉化、切布局与主题、校验关键 mod
