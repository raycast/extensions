# Ward — AI Agent Audit

See what Claude Code and Codex already did on your Mac without leaving Raycast: secret file references, live-looking secrets in context, destructive commands, and network commands.

Strictly **read-only**: runs `ward audit --days <7|30|90> --json` locally with zero network calls and zero telemetry.

## Prerequisites

Install the [`ward`](https://github.com/whereisdw/ward) CLI.

On Apple Silicon Macs (Homebrew):

```sh
brew install whereisdw/ward/ward
```

On Intel Macs (or any Mac with Rust installed):

```sh
cargo install ward-audit
```

## Features

- **Audit AI Agents**: Summarizes local Claude Code (`~/.claude/projects`) and Codex (`~/.codex/sessions`) session logs
- Switch between **Last 7 Days**, **Last 30 Days**, and **Last 90 Days**
- Copy the full CLI command (`ward audit --days <N>`) to inspect exact lines in your terminal
