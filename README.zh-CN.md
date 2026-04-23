# AiTerm

一个支持多家 AI 服务商、拥有持久 Shell 上下文的 AI 终端。以 Electron 桌面应用形式发布，同时保留传统 CLI 模式；基于 xterm.js 实现本地与 SSH 终端，并在侧边栏集成可读取终端输出、提出并执行命令（审批模式可配置）的 AI 助手。

**English README: [README.md](./README.md)**

---

## 功能特性

- **Electron 图形界面**，采用三栏布局：左侧会话列表、中间终端标签页、右侧 AI 助手。
- **多标签 Shell** — 可同时打开多个本地 Shell 或保存的 SSH 配置。每个标签页都是通过 `node-pty` 启动的真实 PTY。
- **AI 助手** — 可就屏幕上的内容提问。助手能够提出 Shell 命令；根据当前审批模式，你可以逐条确认、自动通过只读命令，或完全自动执行。
- **双服务商支持** — OpenAI 与 Anthropic，可在设置中即时切换。
- **SSH 配置管理** — 保存 Host / User / 端口 / 密钥文件 / 可选密码，并具备密码自动填充。配置序列化到 `~/.aiterm/config.json`。
- **会话持久化** — 每个对话均保存到磁盘，可随时回到以往的会话及其终端上下文。
- **命令行模式** — `aiterm start` 可直接进入 PTY 驱动的 Shell 会话，无需 GUI，适合脚本化使用或纯 SSH 场景。

## 项目结构

```
src/
├── agent/          # 智能体循环：工具调用、审批、流式输出
├── chats/          # 会话持久化（~/.aiterm/chats/*.json）
├── cli/            # 基于 commander 的 CLI 入口
├── config/         # ~/.aiterm/config.json 的 Zod 校验与加载
├── context/        # 为智能体维护的终端滚动缓冲上下文
├── gui/            # Electron 主进程 + 预加载 + 渲染进程
│   ├── main.ts
│   ├── preload.cts
│   └── renderer/   # index.html、renderer.js、styles.css
├── providers/      # OpenAI / Anthropic / Mock 三种服务商适配
├── pty/            # NodePtySession 与 Shell 启动逻辑
├── ssh/            # SSH 配置辅助函数
└── utils/          # 日志、系统信息等工具
scripts/
├── ensure-node-pty-helper.cjs   # postinstall：准备 node-pty 原生依赖
└── strip-xattrs.cjs             # electron-builder afterPack：清理 macOS 扩展属性
tests/              # vitest 单元 + 冒烟测试
```

## 环境要求

- **Node.js** 20.x 或更高（已在 22.x 下测试）。
- **npm** 10.x。
- **macOS / Linux / Windows** — 若需构建 GUI 安装包，`electron-builder` 需要在对应平台上运行（见下文）。
- **node-pty 原生模块** — 通过 `postinstall` 与 `electron-builder` 的 rebuild 钩子自动编译。
- **OpenAI 和/或 Anthropic 的 API Key**，保存在 `~/.aiterm/secrets.json`（权限 0600），或从 `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` 环境变量读取。

## 安装

```bash
git clone <仓库地址>
cd AiTerm
npm install
```

`npm install` 会触发 `scripts/ensure-node-pty-helper.cjs`，确保 node-pty 的辅助程序与当前 Node ABI 匹配。

## 运行

### 图形界面（推荐）

```bash
npm run gui          # tsc && electron dist/gui/main.js
```

首次运行：
1. 点击右上角聊天面板里的 ⚙ 打开设置。
2. 选择服务商与模型（默认：`openai` / `gpt-4.1-mini`）。
3. 粘贴 API Key。Key 会以权限 `0600` 写入 `~/.aiterm/secrets.json`；字段中显示掩码代表已保存，输入新值会覆盖。
4. 如有需要，在「设置 → SSH Profiles」里添加 SSH 配置。

### 命令行

```bash
npm run build
npm start            # node dist/index.js start
npm run doctor       # node dist/index.js doctor
```

`npm start` 直接进入原始 PTY 会话（自动识别 zsh/bash/pwsh）。`doctor` 会打印诊断信息：识别到的 Shell、Node 版本、配置文件路径、各服务商 Key 是否已配置。

### 开发模式（免构建）

```bash
npm run dev          # tsx src/index.ts
npm run debug        # 附加 Node 调试器
```

## 开发

```bash
npm run build        # TypeScript → dist/
npm test             # vitest run
npm run test:watch   # vitest 监听模式
```

## 打包 / 分发

`package.json` 的 `build` 字段已配置好 electron-builder。

| 脚本 | 作用 |
| --- | --- |
| `npm run pack` | 生成未打包目录（`release/` 下），用于快速冒烟测试（`electron-builder --dir`）。 |
| `npm run dist:mac` | 构建 macOS 的 `.dmg` + `.zip`（默认 arm64）。 |
| `npm run dist:mac:clean` | 与 `dist:mac` 相同，但会先删除 `release/` 并清理 Electron 缓存中的扩展属性。当遇到 codesign 报 "detritus not allowed" 时使用。 |

`afterPack` 钩子 `scripts/strip-xattrs.cjs` 会在 `codesign` 运行之前，使用 `ditto --norsrc --noextattr --noacl` 彻底清理 macOS 应用包，从而避免在新版 macOS 上频繁出现的 "resource fork, Finder information, or similar detritus not allowed" 报错。

> 仅做 ad-hoc 签名。当前配置 `hardenedRuntime: false` 且使用 `-` 作为签名身份。在本机运行没有问题，但若要分发到其他 Mac，需要配置 Apple Developer ID 并做公证。届时可在 `build.mac` 中补上 `identity` 与 entitlements。

## 配置

### `~/.aiterm/config.json`

首次运行时自动生成（或使用 `npm start config init`）。字段由 `src/config/schema.ts` 中的 Zod schema 校验：

```json
{
  "defaultProvider": "openai",          // "openai" | "anthropic"
  "defaultModel": "gpt-4.1-mini",
  "approvalMode": "ask",                // "ask" | "balanced" | "full-auto" | "locked"
  "shellProfile": "auto",               // "auto" | "zsh" | "bash" | "pwsh" | "wsl-zsh"
  "workspaceRoot": null,
  "envKeySources": ["OPENAI_API_KEY", "ANTHROPIC_API_KEY"],
  "sshProfiles": [
    {
      "id": "…",
      "name": "prod-box",
      "host": "example.com",
      "user": "ubuntu",
      "port": 22,
      "identityFile": "~/.ssh/id_ed25519",
      "extraArgs": ["-A"],
      "startupCommand": "exec $SHELL -l"
    }
  ]
}
```

### 审批模式（approvalMode）

| 模式 | 行为 |
| --- | --- |
| `ask` | 智能体想执行的每条命令都需要显式确认。 |
| `balanced` | 只读命令（`ls`、`cat`、`git status` 等）自动通过；会修改状态的命令仍需确认。 |
| `full-auto` | 所有命令自动执行，请谨慎使用。 |
| `locked` | 智能体不能执行任何命令，仅能聊天。 |

### `~/.aiterm/secrets.json`

权限 `0600`，切勿提交到仓库。在设置中粘贴的 API Key 会写入此文件。若文件缺失，应用会回退到 `process.env.OPENAI_API_KEY` / `ANTHROPIC_API_KEY`。

## 故障排查

**`codesign` 报 "resource fork, Finder information, or similar detritus not allowed"**
先执行 `npm run dist:mac:clean`。如果仍然失败，macOS Tahoe 在这方面尤为严格，通常升级 Electron（`npm i -D electron@latest`）即可解决。

**启动时打印 `IMKCFRunLoopWakeUpReliable` 错误**
macOS 输入法框架的无害警告，源自 Electron 本身，可以忽略。

**升级 Node 或 Electron 后 node-pty 原生模块报错**
```bash
rm -rf node_modules package-lock.json
npm install
npx electron-builder install-app-deps
```

**切换标签页时终端出现多出的空行提示符**
已在 `src/gui/main.ts` 中将 `terminal:ready` 处理函数改为空实现修复。如果你基于较早的提交分叉，该处理函数原本会在每次切换标签时写入一个 `\r`。

## 路线图 / TODO

### 服务商与集成
- [ ] **接入更多 LLM 服务商** — Google Gemini、xAI Grok、Azure OpenAI、DeepSeek，以及通过 Ollama / llama.cpp 运行的本地模型。
- [ ] **支持 MCP（Model Context Protocol）** — 让智能体对接第三方工具服务器（数据库、GitHub、Jira、文件系统等）。
- [ ] **插件系统** — 允许第三方扩展注册命令、服务商、UI 面板以及智能体工具。

### 智能体能力
- [ ] **一等公民的文件编辑 + diff 预览** — 智能体可直接提出对文件的修改（而不仅是执行 shell 命令），以可审阅的 diff 形式呈现后再应用。
- [ ] **自动注入 Git 上下文** — 在 Git 仓库内时，自动把当前分支、未提交 diff、最近提交带入智能体上下文。
- [ ] **文件与符号的 @ 提及** — 在对话中输入 `@path/to/file.ts` 或 `@functionName` 即可把对应内容拉入上下文。
- [ ] **项目级配置** — 仓库中的 `.aiterm/config.json` 可覆盖用户配置（按项目固定服务商、模型或系统提示）。
- [ ] **自定义系统提示 / 角色预设** — 可保存多组预设，按会话或项目挂载（代码评审、Debug、SRE 等）。

### 终端体验
- [ ] **单标签内分屏** — 类 tmux 的横竖分屏，方便同时看服务端日志和手动操作。
- [ ] **Shell 集成** — 捕获命令退出码、执行耗时并在缓冲区标记提示符（类似 iTerm2），智能体可据此判断每条命令是否成功。
- [ ] **持久化命令历史搜索** — 跨所有会话模糊搜索历史命令，而不局限于当前 shell 的 history。
- [ ] **命令片段 / 模板** — 保存带参数的命令模板，通过变量快速调用。
- [ ] **UI 改进** — 优化三栏布局，支持标签页拖拽、面板可调节宽度，改进聊天渲染（代码块、diff、表格等）。
- [ ] **浅色主题** — 抽象主题色变量（当前仅深色），默认跟随系统 `prefers-color-scheme`。
- [ ] **自定义快捷键** — 允许重映射新建标签、切换标签、发送至聊天、确认命令等快捷键。

### 持久化与可观测性
- [ ] **Token 与费用统计** — 按会话 / 按天 / 按服务商统计累计用量，可设置预算上限告警。
- [ ] **导出会话为 Markdown** — 将对话连同终端输出导出为易读的 Markdown 记录便于分享。
- [ ] **会话录制与回放** — 录制终端 + 聊天会话并可时间轴回放（适合 bug 反馈与文档编写）。
- [ ] **长会话自动压缩** — 自动摘要较早的对话轮次，避免长对话撑爆上下文窗口。

以上任何方向都欢迎贡献代码 —— 动手前请先开 issue 讨论范围。

## 许可证

除非仓库中另有说明，本项目目前为私有代码 / 未发布许可。
