# Agent Status for Raycast

Agent Status adds a native widget to Raycast 2.16 or later on macOS. Open Raycast to see which local sessions need your input, are working, or have finished. Select the **Agent Status** card and choose **Open Agent Sessions** from its actions to search the last seven days of tracked sessions. Use the sort menu or **⌘P** to switch between **Most Recent** and **Priority**. Priority places sessions that need input and errors first, then working sessions. Click a session to open it, or use **⌘I** in Agent Sessions for status details.

![Agent Sessions in Raycast, sorted by priority with sample sessions](media/agent-sessions.png)

## Setup

Requires macOS, Raycast 2.16 or later, [Node.js 22 or later](https://nodejs.org/en/download), and at least one supported agent.

1. Open **Agent Sessions** from Raycast. Choose **Connect Agents**. If the list already has sessions, open **Actions** and choose **Manage Agent Connections**.
2. Select your agent and choose **Connect Agent**. Raycast asks before it edits the agent’s hook configuration.
3. For Codex, review the Agent Status hooks in **Settings → Hooks** on Desktop or **/hooks** in the CLI. Start a new local session in the agent.
4. Open **Manage Widgets** in Raycast and add **Agent Status**.

**Agent Connections** shows hook configuration status. The inbox shows session activity after the agent sends its first event. Use **Repair Agent Hooks** if you move or replace Node.js. Use **Disconnect Agent** before uninstalling the extension to remove its entries from that agent’s configuration.

The installer copies its recorder to `~/Library/Application Support/Agent Status/record-event.mjs`. Configuration backups are in the `backups` folder at the same location. The extension keeps local status records in the `sessions` folder for Agent Sessions.

## Coverage

| Source | Signals |
| --- | --- |
| Claude Code CLI and Claude Desktop Code | Local session and turn events, input requests, turn errors, interruption, and subagent start and stop |
| Codex Desktop and CLI | Local session and turn events, tool approval requests, interruption, and subagent start and stop |
| Antigravity App, CLI, and IDE | Local session and model activity, completion, cancellation, and errors. Google’s documented hooks do not expose an approval-wait event. |
| Grok Build Terminal UI | Local session and turn events, completion, and reported turn errors |
| Cursor and Grok Build Agents Window | Local session and turn events through their shared hooks |
| OpenCode CLI and Desktop | Local session activity, retries, permission requests, questions, and errors through a local plugin |
| Gemini CLI | Local session and turn events, tool permission notifications, and completion |
| Qoder Desktop and CLI | Local session and turn events, permission requests, questions when reported, and turn errors |
| TRAE IDE | Local session and turn events, questions, reviews, and permission notifications. Enable Hooks in TRAE Settings. |
| Claude Desktop Cowork and Chat | Live status unavailable. Cowork cloud tasks require a separate integration. |

Open desktop, remote, and cloud sessions appear only if an installed hook runs on this Mac. Claude and Codex surface detection uses local process ancestry. Antigravity uses the source directory included in its hook payload. When the IDE shares the desktop runtime, both report under **Antigravity · App / IDE**. The widget labels unrecognized origins as **Source unknown**. Antigravity’s documented hooks do not provide a separate lifecycle for each internal subagent.

## Open a session

Click a session row in the widget or press its number shortcut. Use the row’s action menu for alternatives.

Choose **Hide Until Next Use** in a widget row’s actions to hide that conversation from the widget until you reopen it or start a new turn. It remains searchable in Agent Sessions.

- Codex opens the matching local thread in the desktop app. If a status event has no saved local chat, the action reports that instead of sending a broken link. Claude Desktop Code uses Claude’s local session metadata to find the matching session.
- For CLI sessions, use **Resume in Terminal** to open the saved conversation. Choose **Terminal for CLI Sessions** in the Agent Status extension settings. Terminal.app is the default. Ghostty and cmux are supported, and iTerm2 opens its command review dialog before running the command.
- If the original iTerm2 pane is still open, **Show iTerm2 Session** brings it to the front. With Warp, use **Open Warp and Copy Resume Command**, then paste the command in the new window. **Copy Resume Command** also works with other terminals.
- Raycast uses the session’s original working folder when available. For older records without that folder, start a new turn in the original session to record it, or copy the resume command and run it from the project folder.
- An Antigravity desktop or IDE row opens the app. Google does not document a link that selects an existing desktop conversation.

Start a new turn in a session to give older records their navigation references.

## Data and refresh

Each hook runs briefly and replaces one local JSON status file. It stores a hashed session ID, project folder name, source, state, update time, and a category for input requests. It also keeps a local session reference and working folder for supported CLI resume commands, plus the iTerm2 session ID when available. When Claude Code supplies a custom title in a hook, the recorder keeps the title in the same local file. The recorder does not store prompts, messages, tool arguments, or transcript paths. Raycast reads these files directly. The app has no network listener or background service.

The widget checks for status updates about every 1.5 seconds while visible. Raycast can refresh its hidden card every 10 seconds. The widget shows up to three sessions updated in the last 24 hours, with input requests, reported errors, and working sessions first.

The widget shows conversation titles from Claude Code, Codex, Antigravity, and OpenCode when available. Untitled sessions show their project folder or a short session reference. Hover over the status icon to see which agent a row belongs to and read the full title when available. **Copy Conversation Title** also copies the full title. **Open Agent Sessions** opens the searchable list.

**Error** means the agent reported a failure. **Retrying** means OpenCode reported a retry. The widget shows **Check Status** after 30 minutes without an event from a working or retrying session, or after four hours without an update to an input request. Check the source app to see if the session is still active.

Agent Status uses Claude Code’s permission-prompt notification to show **Approval needed**. For Codex and Qoder, it gives permission checks three seconds to resolve before showing the badge. A tool completion clears the badge.

For Antigravity, Codex, and OpenCode, Raycast also checks local history for a later completion when the hook state is stale. A later turn completion can clear a stale approval badge. Questions and other input requests keep their status.

Raycast shows one row per conversation. A subagent that is still working or needs attention can update its parent conversation’s status. Raycast checks local conversation history for Codex, Claude Code, Antigravity, OpenCode, Cursor, Grok Build, Qoder, and Gemini CLI. When Raycast cannot verify a source’s history, it hides expired input or working records and still shows recent activity.

- [Raycast Widget API](https://developers.raycast.com/api-reference/widget)
- [Claude Code hooks](https://code.claude.com/docs/en/hooks)
- [Codex hooks](https://learn.chatgpt.com/docs/hooks)
- [Google Antigravity hooks](https://antigravity.google/docs/hooks/)
