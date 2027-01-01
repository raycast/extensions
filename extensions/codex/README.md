# Codex for Raycast

Monitor and manage your Codex threads, MCPs, projects, and usage directly from Raycast.

## Commands

### Manage MCP Servers

Inspect the MCP servers Codex knows about, their sign-in state, where each one is configured, and the tools they offer.

- Install, edit, enable, disable, or uninstall servers in your personal Codex configuration.
- Show Project Servers lists the MCP servers a Codex project's own configuration adds, picked from your Codex projects or any folder. Codex keeps project configuration read-only.
- Admin-managed configuration shows up too, and stays locked.
- Start Codex OAuth sign-in and reload MCP configuration.
- Show Configuration hides recognized secrets, including credentials in server URLs and command arguments. The command never runs MCP tools or MCP server processes.
- Uninstall deletes only the selected Codex configuration entry. The server's software and any OAuth access stay in place.

### Search Projects

Browse the projects configured in the Codex desktop app, including their pinned order, primary and attached folders, and the threads assigned to them.

- **Open in Codex** (⌘↵) opens a new composer with the saved project selected, keeping the desktop app's current mode.
- **New Thread** (⌘N) asks for an optional prompt, then opens a composer in the selected project with it filled in, from the project list or its thread list, including empty projects.
- Open an assigned thread in Codex.
- Reveal available project folders in Finder or copy their paths.
- Inspect project folder and activity details.
- Refresh to re-read Codex's project data. The command never writes to it.

### Usage Stats

View your Codex rate limits and token usage.

- Rate limits per plan window, with percent used and the next reset time.
- Each available rate limit reset credit with its own expiry date, when your plan includes them.
- Token usage for today, the last 7 days, and all time, plus your current daily streak. Usage comes from Codex's account statistics and can take time to reflect recent activity.
- Credit balance and monthly credit spend appear when Codex reports them. These are separate from rate limit reset credits.
- Refresh on demand, or jump straight to Codex.

### Codex Usage Widget

In Raycast, open **Manage Widgets** and add **Codex Usage** to see your remaining allowance and next reset in Root Search.

Open **Configure Widget** to choose an accent color, a layout, and what opens on click or Enter (Usage Stats, Search Threads, or Open Codex).

- **Nested Rings** and **Numbers Only** show up to four readings in the order you choose. The defaults are plan allowance, reset time, available credits, and the latest local session's tokens. Put your most important reading first for narrow cards. Choose **Hidden** to skip a slot. Duplicate and unavailable readings are skipped.
- Other choices include the second plan limit, monthly credit spend, today's tokens, tokens over seven days, and a forecast. The forecast estimates when your allowance may run out using average usage since the window started. It appears after at least 15 minutes, 5% of the window, and 1% usage.
- **Dials** show just the allowance and reset time, preferring the weekly window. **Activity Chart** plots daily token usage over the last 14 days. Neither layout reads local threads.
- While the widget is running it refreshes shortly after a scheduled plan reset. If one request fails, only its readings are marked as stale. Other metrics keep updating. Use **Refresh Usage** to retry.

### Search Threads

Browse active and archived Codex threads. Search recent names, working directories, and previews immediately; queries of at least three characters search your full transcript history.

- Guardian approval reviews are hidden by default. Choose **Show Guardian Reviews** in Actions to include them in the list and search results, independently of **Show Child Threads**.
- Each thread shows its working directory, git branch, model and reasoning effort, and subagent count.
- **Resume** in the Codex app, or in your terminal with the `codex resume` command. Resume in Terminal opens the app set in the **Terminal App** preference.
- **Browse Child Threads** to see what a thread started: subagents, scheduled automations, and the review, compaction, memory, and Guardian threads Codex runs on its own.
- **Summarize** a thread, then copy or paste the result, or **auto-rename** it with Raycast AI. You can also rename the last 5 to 50 threads in one pass.
- **Fork**, **archive**, **unarchive**, or permanently **delete** threads.
- **Export** a thread to Markdown, saved to your Downloads folder.
- **Show Matches** during a transcript search lists every place the term appears in a thread's messages, and opens that part of the conversation.
- **Copy** a thread's ID, resume command, working directory, deeplink, or last message.

### New Thread

Start a new thread in your default working directory.

### New Thread with Prompt

Start a thread with a typed prompt and a working-directory picker. The picker lists subfolders from your Working Directory Root, with recent thread counts when available, plus a Choose Folder option with a native folder chooser.

### New Thread from Clipboard

Start a thread using clipboard text as the prompt. It opens in your Default Working Directory, or the app's default when that preference is empty.

### New Thread from Selected Text

Start a thread using selected text from the frontmost application as the prompt. It opens in your Default Working Directory, or the app's default when that preference is empty.

Assign this command a hotkey in Raycast to send a selection directly to Codex without an intermediate form. If the selection is empty or cannot be read, the command shows a message and does not start a thread.

### Open Codex

Open Codex in the ChatGPT desktop app.

## Setup Requirements and Guidance

- ChatGPT desktop app for macOS with Codex available
- Raycast Pro required for AI features like Summarize and Auto Rename actions.
- Installed Codex CLI. Extension auto-detects binary in this priority:
  1. The **Codex CLI Path** preference (set manually if none below match)
  2. The ChatGPT app bundle (`/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`, or `Contents/Resources/codex` in older app versions)
  3. `~/.codex/packages/standalone/current/codex` (standalone installer)
  4. `/opt/homebrew/bin/codex` (Homebrew on Apple Silicon)
  5. `/usr/local/bin/codex` (Homebrew on Intel)
  6. `~/.local/bin/codex`
  7. Your login shell (`command -v codex`)

## Extension Settings (configurable in Raycast)

| Preference                    | Description                                                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Default Mode**              | Which mode new threads open in: Codex, Work, or Chat. Working directory settings apply to Codex and Work.                         |
| **Default Working Directory** | Default directory for all new Codex threads, used when you don't pick a folder.                                                   |
| **Working Directory Root**    | Folder whose direct subfolders become the working directory choices in New Thread with Prompt (for example, ~/projects or ~/dev). |
| **Terminal App**              | Terminal that Resume in Terminal opens: Terminal, Ghostty (1.3 or later), iTerm2, or Rex.                                         |
| **Codex CLI Path**            | Path to the Codex CLI binary. Leave blank to auto-detect using the search order above.                                            |

## Contributing via Raycast

1. Use the `Fork Extension` action in Raycast's root search
2. Run `npm install && npm run dev` from the extension folder

When submitting changes, add yourself to contributors in `package.json` and update `CHANGELOG.md`.
