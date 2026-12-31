# Qoder Sessions

Search your local Qoder sessions in one place — from the Qoder CLI, the Qoder desktop app, and Qoder IDE — and jump back into the original environment.

## Sources and capabilities

| Source | Icon label | Storage read locally | Search depth | Primary action |
| --- | --- | --- | --- | --- |
| Qoder desktop app (`qoder`) | Qoder app icon | `main.sqlite` (`com.qoder.app.stable`) | Title and message text | Opens Qoder and copies the session title to paste into app history search |
| Qoder IDE (`qoderide`) | Qoder IDE icon | `local.db` | Session title, workspace path, and name | Opens the original workspace or folder in Qoder IDE and copies the session title |
| Qoder CLI (`qodercli`) | Terminal icon | Session JSONL files under `~/.qoder/projects` | AI session title or first prompt, last prompt, and full message text (via ripgrep when available) | Runs `qodercli --resume <session-id>` in the original working directory |

Type `qoder`, `qoderide`, or `qodercli` in the search bar to list only sessions from that source.

### Notes on Qoder App and Qoder IDE sessions

- Qoder desktop app conversations also write a JSONL transcript on disk. This extension groups them under `qoder` (their origin app) and still uses that transcript for `View Transcript` and, when available, `Resume with qodercli in Terminal`.
- Qoder desktop app does not expose a public URL scheme that opens a specific chat session directly. Opening a `qoder` session brings Qoder to the front and copies the title so you can paste it into the app's history list.
- Qoder IDE stores message bodies encrypted on disk, so only titles, workspace paths, and timestamps are searchable for `qoderide` items without a local JSONL transcript. Sessions based on a multi-root `.code-workspace` file or a worktree directory are reopened with that exact workspace target.

## Preferences

- **Qoder CLI**: Command used to resume sessions (default: `qodercli`).
- **Terminal**: Terminal application used by **Resume in Terminal** (`Terminal` and `iTerm2` launch the command directly; `Warp` and `Ghostty` copy the resume command to your clipboard).
- **Subagents**: Include subagent transcripts stored in subdirectories.

## Privacy

This extension only reads local files and databases on your Mac. It makes no network requests, collects no analytics, and never accesses the macOS Keychain. Your prompts and transcripts never leave your machine.
