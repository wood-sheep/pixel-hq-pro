# Pixel HQ Pro

给 [Herdr](https://github.com/herdrdev/herdr-app) 用的**主题包**：在 [Pixel HQ](https://github.com/bnhan2710/pixel-hq) 的像素工位风格上做了中文改造与长文阅读优化，并把 **Herdr Line 状态栏、Chat（herdr-chat）、AgentFlow 工作台、界面汉化层** 等一起打进一个可一键安装的包。

> 非官方整合包：不包含也不修改 Herdr 本体，全部是配置目录（`~/.config/herdr-app`）里的 `mods/`、`themes/`、`layouts/`、`pond-*` 资源。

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

## 包里有什么

| 组件 | 说明 |
|---|---|
| **布局** | `layouts/pixel-hq-plus.json`（主推：左侧像素工位侧栏 + 全宽工作区）、`layouts/pixel-hq.json`（经典 Pixel HQ 布局） |
| **主题** | `themes/pixel-hq-plus.json`、`themes/pixel-hq.json`（Catppuccin 系配色） |
| **Pixel HQ 改造** | `company-*` 系列：工程楼层（像素员工）、空间/本机线路、用量、品牌、标签页、面板头、菜单、Toast 等，带中文文案与折叠/对齐/选中态等本地改动 |
| **Herdr Line** | `ccline` 状态栏（模型 / 上下文 / 缓存 / 额度 / 目录等），含 Qwen Code、MiniMax Code 适配 |
| **Chat** | [herdr-chat](https://github.com/ChmaraX/herdr-chat) 0.8.0（`chat`、`chat-agents`、`chat-menu`、`chat-side`、`new-chat`）+ 本机定制：长思考/工具输出折叠、阅读列居中、轮次分隔线与消息头（MiniMax 标 + 时间）、「执行过程」胶囊、自绘表格（行 hover + 复制）、圆形回底部按钮等；运行时会装到 `~/.local/share/pixel-hq-pro/herdr-chat` |
| **AgentFlow** | `agentflow-pilot` 任务工作台（需要本机的 agentflow-mvp 项目位于 `~/Documents/code/工作流/agentflow-mvp`；缺它时其余功能不受影响） |
| **界面汉化** | [herdr-app-zh](https://github.com/xinchesama/herdr-app-zh)：把 Herdr 自带 `mods/`、`frame/` 的文案翻成中文，并装好 macOS launchd 守护（`io.github.herdr-app-zh`）在 Herdr 每次重写文件后重新应用 |
| **池塘角色** | `pond-agents.json` + `pond-figures/`（AI 娘等角色形象，可在「角色形象」里按会话选择） |
| **其它 mods** | 文件树/编辑器/搜索/差异/选择器/提示框/自动化/用量等共 80 个（完整清单见 `tools/mods.txt`） |

## 依赖

- Herdr app 0.1.x（本包在 **0.1.21** / herdr-core **0.1.23** 上验证）、命令行 `herdr-app`
- `python3`（界面汉化层）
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
