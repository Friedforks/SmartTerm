# AiTerm

A multi-provider AI terminal with persistent shell context. Ships as an Electron desktop app with a traditional CLI mode, xterm.js-based local + SSH shells, and a side-panel chat assistant that can read the terminal output and propose / run commands (with configurable approval).

**中文版 README: [README.zh-CN.md](./README.zh-CN.md)**

---

## Features

- **Electron GUI** with three panes: chat history (left), terminal tabs (center), chat assistant (right).
- **Multi-tab shells** — open multiple local shells or saved SSH profiles at the same time. Each tab is a real PTY via `node-pty`.
- **Chat assistant** — ask questions about what's on screen. The agent can propose shell commands; you approve, auto-approve read-only commands, or run fully-automatic depending on the approval mode.
- **Two providers** — OpenAI and Anthropic. Switch on the fly in Settings.
- **SSH profiles** — stored host / user / port / identity file / optional password, with automatic password prompt autofill. Profiles are serialized under `~/.aiterm/config.json`.
- **Persistent chats** — every chat thread is saved to disk so you can revisit a previous session and its terminal context.
- **CLI mode** — `aiterm start` drops straight into a PTY-backed shell session without the GUI, useful for scripting or SSH-only use.

## Project layout

```
src/
├── agent/          # Agent loop — drives tool calls / approvals / streaming
├── chats/          # Chat persistence (~/.aiterm/chats/*.json)
├── cli/            # commander-based CLI entrypoint
├── config/         # Zod schema + loader for ~/.aiterm/config.json
├── context/        # Rolling terminal-buffer context for the agent
├── gui/            # Electron main + preload + renderer
│   ├── main.ts
│   ├── preload.cts
│   └── renderer/   # index.html, renderer.js, styles.css
├── providers/      # openai / anthropic / mock provider adapters
├── pty/            # NodePtySession, shell launch logic
├── ssh/            # SSH profile helpers
└── utils/          # logger, os helpers, etc.
scripts/
├── ensure-node-pty-helper.cjs   # postinstall helper for node-pty native build
└── strip-xattrs.cjs             # electron-builder afterPack: scrubs macOS xattrs
tests/              # vitest unit + smoke tests
```

## Requirements

- **Node.js** 20.x or newer (tested on 22.x).
- **npm** 10.x.
- **macOS / Linux / Windows** — for GUI builds, `electron-builder` needs the matching host OS to produce platform installers (see below).
- **node-pty native module** — rebuilt automatically on install via the `postinstall` and `electron-builder` rebuild hooks.
- **OpenAI and/or Anthropic API key**, stored in `~/.aiterm/secrets.json` (chmod 0600) or picked up from `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` env vars.

## Install

```bash
git clone <repo-url>
cd AiTerm
npm install
```

`npm install` triggers `scripts/ensure-node-pty-helper.cjs`, which makes sure node-pty's helper binary is in place for the current Node ABI.

## Run

### GUI (recommended)

```bash
npm run gui          # tsc && electron dist/gui/main.js
```

First run:
1. Open Settings (⚙ in the top-right of the chat panel).
2. Pick a provider + model (defaults: `openai` / `gpt-4.1-mini`).
3. Paste an API key. Keys are saved to `~/.aiterm/secrets.json` with permissions `0600`. Masked values in the field mean a key is already saved; typing a new one overwrites it.
4. Optionally add SSH profiles under Settings → SSH Profiles.

### CLI

```bash
npm run build
npm start            # node dist/index.js start
npm run doctor       # node dist/index.js doctor
```

`npm start` drops you into a raw PTY session (zsh/bash/pwsh auto-detected). `doctor` prints a diagnostic dump: detected shell, Node version, config file locations, and whether each provider's key is configured.

### Dev mode (no build step)

```bash
npm run dev          # tsx src/index.ts
npm run debug        # attach a Node inspector
```

## Development

```bash
npm run build        # TypeScript → dist/
npm test             # vitest run
npm run test:watch   # vitest in watch mode
```

## Packaging / distribution

electron-builder is wired up via the `build` field in `package.json`.

| Script | Purpose |
| ------ | ------- |
| `npm run pack` | Unpacked bundle in `release/` for quick smoke testing (`electron-builder --dir`). |
| `npm run dist:mac` | Build `.dmg` + `.zip` for macOS (arm64 by default). |
| `npm run dist:mac:clean` | Same as `dist:mac` but nukes `release/` and strips xattrs from Electron caches first. Use when codesign complains about "detritus not allowed". |

The `afterPack` hook `scripts/strip-xattrs.cjs` automatically scrubs the macOS app bundle with `ditto --norsrc --noextattr --noacl` before `codesign` runs, which avoids the "resource fork, Finder information, or similar detritus not allowed" error seen on newer macOS versions.

> Ad-hoc signing only. The bundled config sets `hardenedRuntime: false` and signs with `-`. That's fine for running the app on the build machine, but distributing to other Macs requires a proper Developer ID + notarization. Add `identity` + entitlements in `build.mac` when you're ready.

## Configuration

### `~/.aiterm/config.json`

Created on first run (or with `npm start config init`). Validated by the Zod schema in `src/config/schema.ts`:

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

### Approval modes

| Mode | Behavior |
| ---- | -------- |
| `ask` | Every command the agent wants to run requires explicit approval. |
| `balanced` | Read-only commands (`ls`, `cat`, `git status`, etc.) auto-approve; mutating commands still prompt. |
| `full-auto` | All commands run without prompting. Use with care. |
| `locked` | The agent cannot execute commands at all — chat only. |

### `~/.aiterm/secrets.json`

Stored with mode `0600`. Never committed. Keys pasted in Settings are written here. If the file is missing, the app falls back to `process.env.OPENAI_API_KEY` / `ANTHROPIC_API_KEY`.

## Troubleshooting

**`codesign` fails with "resource fork, Finder information, or similar detritus not allowed"**
Run `npm run dist:mac:clean`. If that still fails, macOS Tahoe in particular is strict about codesign — upgrading Electron (`npm i -D electron@latest`) often resolves it.

**`IMKCFRunLoopWakeUpReliable` error on app start**
Harmless macOS Input Method Kit warning from Electron. Ignore.

**Node-pty native module errors after upgrading Node or Electron**
```bash
rm -rf node_modules package-lock.json
npm install
npx electron-builder install-app-deps
```

**The terminal shows a phantom blank prompt when switching tabs**
Should be fixed — see `src/gui/main.ts`'s no-op `terminal:ready` handler. If you forked from an older commit, the handler was writing a `\r` on every tab switch.

## Roadmap / TODO

### Providers & integrations
- [ ] **More LLM providers** — Google Gemini, xAI Grok, Azure OpenAI, DeepSeek, local models via Ollama / llama.cpp.
- [ ] **MCP (Model Context Protocol) support** — plug third-party tool servers into the agent (databases, GitHub, Jira, filesystems).
- [ ] **Plugin system** — third-party extensions that can register commands, providers, UI panels, and agent tools.

### Agent capabilities
- [ ] **First-class file edits with diff preview** — the agent can propose edits to files (not just run shell commands), shown as a reviewable diff before apply.
- [ ] **Automatic git context** — inject current branch, uncommitted diff, and recent commits into the agent context when inside a repo.
- [ ] **@-mentions for files and symbols** — type `@path/to/file.ts` or `@functionName` in chat to pull content into context.
- [ ] **Project-scoped config** — `.aiterm/config.json` in the repo overrides user config (pin provider/model/system prompt per project).
- [ ] **Custom system prompts / personas** — saved presets you can attach per chat or per project (reviewer, debugger, SRE, etc.).

### Terminal UX
- [ ] **Split panes within a tab** — tmux-style horizontal/vertical splits, useful for server + logs side-by-side.
- [ ] **Shell integration** — capture exit codes, command timing, and mark prompts in the buffer (à la iTerm2) so the agent can reason about what succeeded.
- [ ] **Persistent command history search** — fuzzy-search across all past sessions, not just the current shell's history.
- [ ] **Snippets / command templates** — save parameterized commands and invoke them with variables.
- [ ] **UI improvements** — polish the three-pane layout, tab drag-and-drop, resizable panes, better chat rendering (code blocks, diffs, tables).
- [ ] **Light theme** — themeable color tokens (currently dark-only); follow system `prefers-color-scheme` by default.
- [ ] **Keybinding customization** — remap shortcuts for new-tab, switch-tab, send-to-chat, approve-command, etc.

### Persistence & observability
- [ ] **Token and cost tracking** — running total per chat / per day, per provider, with a configurable budget cap.
- [ ] **Export chat to Markdown** — share a session as a readable transcript with embedded terminal output.
- [ ] **Session recording & replay** — capture a terminal + chat session and scrub through it (great for bug reports and docs).
- [ ] **Long-chat compaction** — auto-summarize older turns to keep the window healthy on long sessions.

Contributions welcome for any of the above — open an issue first to discuss scope.

## License

Private / unlicensed unless specified otherwise in this repository.
