# botd for Raycast

Talk to your [botd](https://botd.sh) sessions from Raycast, start new ones, and answer the approvals they are waiting on. Raycast AI can do the same: `@botd what are my sessions doing?`

This extension is one more front end on the daemon, next to botd's own `bot` TUI and CLI. It speaks botd's [wire protocol](https://github.com/odonckers/botd/blob/main/docs/protocol/index.md) over the local socket, so everything you do here shows up live in every other front end, and the other way round.

## Setup

1. [Install botd](https://github.com/odonckers/botd/blob/main/docs/install.md) and start it: `botd service install`.
2. Install this extension.

The extension finds botd's socket the way botd does: `$XDG_RUNTIME_DIR/botd/server.sock`, else `~/.local/state/botd/run/server.sock`. Raycast does not read your shell's variables, so if you set `XDG_RUNTIME_DIR` or `XDG_STATE_HOME`, copy the socket path that `botd status` prints into the **Socket Path** preference.

Nothing leaves your machine. The extension talks only to the botd socket you point it at.

## Commands

| Command | What it does |
| --- | --- |
| Sessions | Every session, grouped by project and updated live. Open one to read it as it runs, message it, stop it or archive it. |
| New Session | Pick a project, or a folder for a new one, and send the first message. |
| Decisions | The approvals and questions your sessions are waiting on. Answer them here. |
| botd Status | A menu bar item with running sessions and waiting decisions. |

## Raycast AI

Mention `@botd` in Raycast AI. It can list sessions, read one, start one, send a message and wait for the reply, list decisions and answer an approval. Anything that starts work or answers a decision asks you to confirm first.

The **Reply Timeout** preference sets how long Raycast AI waits for a reply before it reports the session as still running.

## What comes next

botd's bots, tasks and quick questions (`bot ask`) are on botd's [roadmap](https://github.com/odonckers/botd/blob/main/ROADMAP.md) for milestone 3. When the wire protocol carries them, this extension adds Ask, Capture, and commands and AI tools for talking to a bot and handing it a task.
