# Pixel HQ Pro

给 [Herdr](https://github.com/herdrdev/herdr-app) 用的**主题包**：在 [Pixel HQ](https://github.com/bnhan2710/pixel-hq) 的像素工位风格上做了中文改造与长文阅读优化，并把 **Herdr Line 状态栏、Chat（herdr-chat）、AgentFlow 工作台、界面汉化层** 等一起打进一个可一键安装的包。

> 非官方整合包：不包含也不修改 Herdr 本体，全部是配置目录（`~/.config/herdr-app`）里的 `mods/`、`themes/`、`layouts/`、`pond-*` 资源。

## 界面截图

以下是在 Windows + Herdr app 0.1.21 / herdr-core 0.1.23、Pixel HQ Pro **v1.0.2** 上的实拍。演示工作区为公开仓库 `pixel-hq-pro`；对话通过 `herdr-chat` 驱动本机的 Qwen Code（本地 `local-qwen/local/bench` 模型）。

> v1.0.2 起 `agenttrail`（Agenttrail Map）已从主题包移除，所以下面右侧不再有旧版截图里的 Map 侧栏，工作区是完整的全宽 Chat。

### Pixel HQ Plus 总览

![Pixel HQ Plus v1.0.2 总览：像素工位、工程楼层与全宽 herdr-chat](docs/screenshots/01-overview.png)

左侧是 Pixel HQ 的工程楼层与「本机线路」：当前在岗的 Qwen Chat 以像素员工显示，空闲、工作与交付状态实时变化；中间是深色 `pixel-hq-plus` 主题下占满工作区的 `herdr-chat`；底部为 `herdr-line` 状态栏。v1.0.2 移除了会占右侧栏的 AgentTrail Map，画面里不再有那块侧栏。

### Herdr Chat × Qwen Code：Markdown 表格、代码块与执行过程

![Herdr Chat 中的 Qwen Code 对话：折叠思考、执行过程胶囊、自绘表格与 Python 代码块](docs/screenshots/02-herdr-chat-qwen.png)

这是同一段对话的聊天区特写（不含左侧像素侧栏）。两条真实消息展示：

- 轮次分隔与消息头（模型标记、时间、`local-qwen/local/bench` 与每轮耗时）
- 可折叠的 `Thought for …` 与「执行过程」胶囊（第二轮完成时显示 5 次工具调用、31s 与完成勾）
- 自绘 Markdown 表格与语法高亮代码块，右上角带一键复制
- 底部 Herdr Line 状态栏显示当前 agent、仓库分支与 `herdr-line` 入口

### 中文界面与外观设置

![Herdr 外观设置：中文界面、布局选择与 Pixel HQ Plus 主题](docs/screenshots/03-settings-zh-theme.png)

Windows 上由 `herdr-app-zh` 实装的汉化界面：设置侧栏（外观/机器/提醒/更新/隐私）、主题区与选项已中文化（部分上游新增文案仍保留英文）。可以直接在设置里切换 `pixel-hq-plus`、`pixel-hq`、Graphite、Ink、Moss、Atom One Dark、Paper 等外观。

## 一键安装

macOS / Linux（需要已装 Herdr，命令行有 `herdr-app`）：

```sh
curl -fsSL https://raw.githubusercontent.com/wood-sheep/pixel-hq-pro/main/bootstrap.sh | bash
```

或者下载 [Release](../../releases/latest) 里的 `pixel-hq-pro.tar.gz`，解压后：

```sh
tar xzf pixel-hq-pro.tar.gz
bash pixel-hq-pro/install.sh
```

装完会自动切到布局 `pixel-hq-plus` 与主题 `pixel-hq-plus`。可选参数：

| 参数 | 作用 |
|---|---|
| `--no-chat` | 不安装 / 不更新 Chat（herdr-chat）运行时 |
| `--no-zh` | 不安装界面汉化层（herdr-app-zh） |
| `--no-activate` | 只拷文件，不切换布局与主题 |
| `--help` | 看用法 |

环境变量 `HERDR_APP_HOME` 可以指定别的 Herdr 配置目录（默认 `~/.config/herdr-app`）。

装之前会把要覆盖的东西备份到 `<配置目录>/backups/pixel-hq-pro-<时间>/`，回滚就是把里面的 `mods/`、`themes/`、`layouts/`、`pond-*` 拷回配置目录。

### Windows（Git Bash）

已在 Windows + Git Bash 实装验证（Herdr app **0.1.21** / herdr-core **0.1.23** / Python 3.10.11 / Node 24.19.0）。`curl ... | bash` 是 macOS/Linux 的写法，Windows 请下载 Release 的 `pixel-hq-pro.tar.gz`，解压后在 **Git for Windows 的 Bash** 里运行：

```sh
cd /c/path/to/pixel-hq-pro
./install.sh
```

注意用 Git 自带的 `bash.exe`（例如 `C:\Program Files\Git\bin\bash.exe`），不要用 `C:\Windows\System32\bash.exe`，后者可能只是未安装发行版的 WSL 启动器。

Windows 上需要留意的点：

- 先用 Herdr 打开过一次窗口，让 `%USERPROFILE%\.config\herdr-app` 存在。脚本会把 `%LOCALAPPDATA%\Programs\herdr-app`、`%LOCALAPPDATA%\Programs\herdr-core`、`~/.qwen/bin/qwen`、`~/.minimax-code` 加进本次安装的 `PATH`，用于识别 `herdr-app`、`hc`、Qwen Code 与 MiniMax Code；装在自定义位置时请提前设置 `HERDR_APP_BIN` 或把这些目录加入 `PATH`。
- Herdr Line（`ccline`）与「全部会话」会自动找可用 Python，并用 PowerShell 的进程表代替 macOS 的 `ps`；不需要手动改 PATH。
- Herdr Line 支持「添加的机器」（`hc machine add`）上的空间：首次进入远程空间时用 `hc file write` 把 `collector.py` 同步到那台机器的 `~/.herdr-line/`，再通过 herdr 远程 `exec` 采集上下文统计；那台机器需要有可用的 Python（`python` / `python3` / `py`），没有时自动退回 Herdr 实时元数据。
- 汉化脚本需要真实的 Python 3.8+。Windows 的 `python3` 可能是 Microsoft Store 的占位程序，安装脚本会优先测试 `python`，不可用时会跳过汉化并给出提示。
- 汉化守护使用包内自带的 `install-autostart.ps1`：写入当前用户的 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`（值名 `HerdrChineseWatcher`），后台运行 `pythonw.exe ...\zh_watch.py`。Herdr 每次启动会重写 `frame/` 与自带 mod 的英文源码，守护会在约 1 秒内把中文重新写回；日志在 `<配置目录>\zh-watch.log`。重装前脚本会先停掉旧的 `zh_watch.py` 进程，避免重复驻留。若用 `HERDR_APP_HOME` 指向了非默认配置目录，脚本只应用汉化、不自动注册守护（自启项默认监控 `~/.config/herdr-app`），请手动以目标目录的 `HERDR_APP_HOME` 运行 `pythonw ...\zh_watch.py`。
- Chat 运行时通过 Node（>= 20）执行 `.mjs` host，`mods/chat/config.json` 会写 Windows 路径（如 `C:/Users/...`）。检测到 Pi 时按上游流程安装 `herdr-chat-lock.ts`；Qwen Code / MiniMax Code 安装在非默认目录时，请在运行安装脚本前加入 `PATH`。
- 想自动切布局/主题，请先让 Herdr 窗口保持运行再执行安装（脚本会调用 `layout.switch` / `app.theme`）。Herdr 没运行时文件仍会装好，但脚本只能警告并跳过切换；之后启动 Herdr，在布局/主题里手动选 `pixel-hq-plus`（或运行 `herdr-app do layout.switch '{"name":"pixel-hq-plus"}'`、`herdr-app do app.theme '{"name":"pixel-hq-plus"}'`）。Herdr 启动后可能把被改写的自带 mod 目录改名为 `*-edited`，这是它对编辑过的内置 mod 的正常处理；`herdr-app check` 与关键 mod 校验应通过。
- Pixel HQ 是深色主题。Windows 的“应用浅色模式”会让 `settings().dark` 为 `false`（浅色外观），与当前实际主题无关；若某些 mod 的浅色图标/图表随系统外观变化，可在 `<配置目录>\settings.json` 显式加 `"appearance": "dark"` 后重启 Herdr。

## 包里有什么

| 组件 | 说明 |
|---|---|
| **布局** | `layouts/pixel-hq-plus.json`（主推：左侧像素工位侧栏 + 全宽工作区）、`layouts/pixel-hq.json`（经典 Pixel HQ 布局） |
| **主题** | `themes/pixel-hq-plus.json`、`themes/pixel-hq.json`（Catppuccin 系配色） |
| **Pixel HQ 改造** | `company-*` 系列：工程楼层（像素员工）、空间/本机线路、用量、品牌、标签页、面板头、菜单、Toast 等，带中文文案与折叠/对齐/选中态等本地改动 |
| **Herdr Line** | `ccline` 状态栏（模型 / 上下文 / 缓存 / 额度 / 目录等），含 Qwen Code、MiniMax Code 适配，并支持「添加的机器」上的远程空间 |
| **Chat** | [herdr-chat](https://github.com/ChmaraX/herdr-chat) 0.8.0（`chat`、`chat-agents`、`chat-menu`、`chat-side`、`new-chat`）+ 本机定制：长思考/工具输出折叠、阅读列居中、轮次分隔线与消息头（MiniMax 标 + 时间）、「执行过程」胶囊、自绘表格（行 hover + 复制）、圆形回底部按钮等；运行时会装到 `~/.local/share/pixel-hq-pro/herdr-chat` |
| **AgentFlow** | `agentflow-pilot` 任务工作台（需要本机的 agentflow-mvp 项目位于 `~/Documents/code/工作流/agentflow-mvp`；缺它时其余功能不受影响） |
| **界面汉化** | [herdr-app-zh](https://github.com/xinchesama/herdr-app-zh)：把 Herdr 自带 `mods/`、`frame/` 的文案翻成中文，并装好守护（macOS launchd `io.github.herdr-app-zh`；Windows 用 HKCU Run `HerdrChineseWatcher`）在 Herdr 每次重写文件后重新应用 |
| **池塘角色** | `pond-agents.json` + `pond-figures/`（AI 娘等角色形象，可在「角色形象」里按会话选择） |
| **其它 mods** | 文件树/编辑器/搜索/差异/选择器/提示框/自动化/用量等共 79 个（完整清单见 `tools/mods.txt`） |

## 依赖

- Herdr app 0.1.x（本包在 **0.1.21** / herdr-core **0.1.23** 上验证）、命令行 `herdr-app`
- Python 3.8+（界面汉化层；Windows 上是 `python`，macOS/Linux 通常为 `python3`）
- 可选：`node`（Chat 运行时）、可用的 agent 命令（`claude`、`qwen`、`mcode`、`pi` …——Chat / 状态栏会自动识别 PATH 里有的）

## 目录结构

```
install.sh          一键安装脚本（拷 mods/themes/layouts/角色 + 装 Chat + 装汉化层 + 切布局）
bootstrap.sh        下载最新 release 并跑 install.sh
VERSION             版本号
payload/            要装进 ~/.config/herdr-app 的文件（mods/ themes/ layouts/ pond-*）
vendor/herdr-chat/  herdr-chat 0.8.0 运行时（含本地定制）
vendor/herdr-app-zh/ 界面汉化层源码
tools/sync.sh       从本机现装配置重新生成 payload（发布新版本时用）
tools/mods.txt      打包的 mod 清单
```

## 致谢

- [bnhan2710/pixel-hq](https://github.com/bnhan2710/pixel-hq)：Pixel HQ 原版（工程楼层、角色、布局、主题）
- [xinchesama/herdr-app-zh](https://github.com/xinchesama/herdr-app-zh)：Herdr 界面汉化层（Apache-2.0）
- [ChmaraX/herdr-chat](https://github.com/ChmaraX/herdr-chat)：Chat 客户端
- [shentry/herdr-line](https://github.com/shentry/herdr-line)：Herdr Line 状态栏
- 其余 mods 来自各自作者，均在配置目录内按原样打包，仅作个人主题分发用途。
