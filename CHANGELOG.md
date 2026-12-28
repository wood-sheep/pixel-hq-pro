# 更新日志

## 未发布（main）

- Windows 安装支持（Git Bash）：自动发现默认安装目录下的 `herdr-app` / `hc` / `herdr-chat`，优先使用可用的 `python` 避开 Microsoft Store 的 `python3` 占位程序，并调用 `install-autostart.ps1` 安装/重启 `HerdrChineseWatcher` 汉化守护（重装不重复驻留）
- README 增加 Windows 安装注意事项：Git Bash 入口、Python/Node、Chat 路径、汉化守护日志、首次启动 `*-edited` 行为及深色主题外观设置
- AgentTrail：按实际渲染主题的 `canvas` 亮度选择深/浅色板，不再使用仅代表系统外观的 `settings().dark`，修复 Windows 浅色模式下 Pixel HQ 深色主题里的 Map 整块变白

## v1.0.0 — 2026-12-29

首个打包版本：

- 打包 Pixel HQ 改造主题：`pixel-hq-plus` 布局 + `pixel-hq-plus` / `pixel-hq` 主题，`company-*` 系列 mod（工程楼层、空间、用量、品牌、标签页等）+ 池塘角色（`pond-agents.json`、`pond-figures`）
- 打包 80 个 mod：Herdr Line 状态栏（`ccline`，含 Qwen Code / MiniMax Code 适配）、Chat 系列、AgentFlow 工作台，以及文件/编辑/搜索/差异/自动化/用量等
- Chat（herdr-chat 0.8.0）运行时与本地定制：长思考/工具输出折叠、阅读列居中、轮次分隔线与消息头、执行过程胶囊、自绘表格（行 hover + 复制按钮）、圆形回底部按钮
- 界面汉化层（herdr-app-zh）：词典替换 + macOS launchd 守护
- 一键安装脚本（`install.sh` / `bootstrap.sh`）：备份、装 mods/主题/布局/角色、装 Chat、装汉化、切布局与主题、校验关键 mod
