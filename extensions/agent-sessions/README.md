# Agent Sessions for Raycast

See which agents need your attention, what’s running, and what just finished. Agent Sessions brings **Codex, Claude Code, Antigravity, Devin Cloud, and Linear Coding Agent** into one Raycast widget, searchable list, and optional menu bar item.

Rows show a question, approval request, or one-line excerpt from the agent’s latest visible response. Local previews need no API key or additional model calls.

![Agent Sessions showing approval requests, grouped workers, and recent replies with sample data](media/overview.jpg)

| Action | Shortcut in Agent Sessions |
| --- | --- |
| Open the selected session in its original app or terminal | Return |
| Toggle the preview | Space with an empty search, or ⌘Y |
| Mark as read | ⌘⇧R |
| Clear a Ready or Idle session | ⌘⇧⌫ |
| Clear all read Ready and Idle sessions | ⌘⌥⌫ |

## Get started in Raycast

1. Open **Agent Sessions** to see recent activity. Local sessions need no API keys. The extension requires macOS and Python 3.9 or newer at `/usr/bin/python3`, available through the Xcode Command Line Tools.
2. In **Manage Widgets**, add **Agent Sessions** to Root Search. Enable **Agent Status Menu Bar** in Raycast settings for counts while the window is closed.
3. For additional approval and question tracking, select **Enable Approval & Question Tracking** under **Tracking** and review the installation prompt. This updates [local agent configuration files](#local-data-and-hooks). Restart the agents and review new Codex hooks in `/hooks`.
4. To remove hooks, select **Lifecycle Hooks Installed**, press ⌘K, and choose **Remove Attention Hooks** before uninstalling the extension. Local event history and backups remain in `~/.local/share/agent-sessions/`.

## Install from source

Requires macOS, [Raycast](https://www.raycast.com/) with widget support, Node.js 22.22.2 or newer, npm, and Python 3.9 or newer. The Raycast collector uses `/usr/bin/python3`, which macOS provides through the Xcode Command Line Tools.

```sh
git clone https://github.com/vsarunhah/agent-sessions-raycast.git
cd agent-sessions-raycast
npm ci
npm run dev
```

Then follow the steps above. From the source directory you can also run `npm run setup-hooks` to install the optional hooks.

## Optional cloud connections

To connect Devin, open **Agent Sessions → Devin Cloud Settings** and enter a Devin v3 service-user key with `ViewOrgSessions` access in **Devin API Key**. Raycast normally detects the organization from the key. If it cannot, enter the **Devin Organization ID** from Devin's **Settings → Devin API**. Set **Devin User ID** to limit the list to one owner. The signed-in Devin CLI shows your ID in `devin auth status`. See the [Devin Teams setup guide](https://docs.devin.ai/api-reference/getting-started/teams-quickstart).

Local sessions started in Linear Workbench are detected automatically through the Linear desktop worker. To include your Linear Coding Agent cloud sessions, add a read-only personal key in **Agent Sessions → Linear Coding Agent Settings → Linear API Key**. Create it in Linear's **Security & access** settings. This reads the latest agent activity and opens the exact session in Linear. [Linear API authentication](https://linear.app/developers/graphql#personal-api-keys)

## Which sessions appear

The widget and menu bar refresh every 10 seconds in the background. Open views poll every 5 seconds. Saved history contributes up to 40 recent sessions per provider from the last 24 hours. Known active sessions and unresolved requests bypass that history limit. Pending requests stay visible until answered, cancelled, or ended, regardless of age. The compact widget shows the first 12, with attention first; **Agent Sessions** shows the full selected set. Old working signals become **Check Status** after 30 minutes unless the live service still confirms activity.

## Status and summary coverage

| Agent | Working / response ready | Needs attention | Open action |
| --- | --- | --- | --- |
| Codex | Local session database and rollout events, plus hooks | Permission requests and input tools via hooks; input tools also detected in logs | Open the exact local thread |
| Claude Code | Local transcript events and hooks | Permission requests, plan approval, user questions, and MCP elicitation via hooks | Open the mapped Desktop session; CLI-only histories use Claude's resume/import link |
| Antigravity | Live local service, with saved database and hook fallback | Live pending approvals, questions, and reviews from `waitingSteps` | Focus the exact conversation in Antigravity |
| Devin Cloud | Devin API session status | Devin API reports when a session waits for input or approval | Open the exact session in the browser |
| Linear Coding Agent | Linear API status and response activities | Input requests and elicitation text | Open the issue or Workbench conversation |

Linear checks up to three pages of sessions and displays a warning if there are more. Within those pages, working and waiting sessions stay visible regardless of age. The remaining history is limited to the 40 most recent results from the past day.

Devin refreshes every 30 seconds while Raycast runs the extension. It reads up to five pages of unarchived sessions and shows a warning if more are available. Within that set, active and waiting sessions stay visible regardless of age, and up to 40 other sessions from the last 24 hours are included. The update uses Devin's structured summary when available or an excerpt from its latest available message. Message excerpts load over successive refreshes. Raycast holds the password preference and sends it only to `api.devin.ai` for read requests.

Antigravity attention detection reads the same live `waitingSteps` collection its UI uses for **Needs Attention**. It distinguishes approval requests, questions, and other review/input requests, and clears attention when the live list clears. This does not require a permission-request hook. Closed/killed sessions are not marked as waiting.

Codex and Claude hooks track pending tool-call and elicitation IDs separately. An unrelated tool finishing cannot clear another request. Matching success/failure results, cancellation, and session end clear requests. Asynchronous questions remain pending even after the agent finishes its reply, until the person responds. Observed transcript results also resolve requests if a post-tool hook was missed. The monitor does not answer permission prompts. Antigravity’s [hook protocol](https://antigravity.google/docs/hooks/) forwards the `allow` response to the remaining hooks and normal permission checks.

Antigravity working status comes from the running app's local `GetAllCascadeTrajectories` service. A live running session appears even before it is saved in the history database, and a long-running task stays active while the live service confirms it. The saved database still supplies recent finished sessions. If the service cannot be reached, the list shows a warning and retains saved history.

## Working with sessions

| Approval details | Grouped workers |
| --- | --- |
| ![An approval request and reported file edits](media/approval.jpg) | ![Two workers on a single Codex session](media/workers.jpg) |


Press Enter on a row or click a widget item to return to the live session. Hooks can identify an iTerm pane or a macOS Terminal tab. For tmux inside those terminals, the opener selects the recorded pane when its session has one attached client. The first Terminal tab selection may prompt for macOS Automation permission. When a hook identifies Cursor or VS Code, Raycast can bring that editor forward. Other terminals use the session link when available.

If the original terminal has closed or the tab cannot be revealed, Raycast uses the session's app link. Choose **Open Linked Session** to open that destination directly, **Copy Session Link** to copy it, or **Copy Resume Command** to return from another terminal.

Use **Clear Session** (⌘⇧⌫) from a Ready or Idle row's action menu. It hides that row across the widget, session list, and menu bar while keeping the agent's conversation intact. A cleared session returns when Raycast detects new work or an attention request.

**Clear All Read Sessions** (⌘⌥⌫) hides Ready and Idle sessions without an unread dot across all agents, including sessions outside the current filter or widget page. Active sessions, parents with live workers, pending requests, errors, and uncertain states stay visible.

In **Agent Sessions**, press **Space** with an empty search field to toggle the preview. Use **⌘Y** while searching or choose **Show Preview** from a session’s action menu. Move through rows with the arrow keys. The pane shows pending requests, active workers, up to 3,000 characters of the latest reply, and GitHub or GitLab review links when available. File edits come from the current turn’s visible transcript records, capped at 20 paths. Edits made through shell commands or missing from the recent log may be absent.

A blue dot marks new Ready results. Leave the preview on a result for 650 ms, choose **Mark as Read** (⌘⇧R), or open the session to clear its dot. Scrolling quickly past a preview leaves it unread. Another finished turn in the same session brings the dot back.

Local sessions with a confirmed Linear Workbench origin open in that Workbench conversation. Raycast prefers the Linear desktop app and can open the Workbench link in a browser when Linear is unavailable.

Codex, Claude Code, Antigravity, and local Linear Workbench workers are grouped under their parent when its identity is available. Use **Open Worker** on the parent to jump to a worker. Workers waiting for input or reporting errors also keep separate rows. Workers with a missing parent stay visible on their own. Finished and idle children leave the list and reappear when work resumes. The parent keeps its own Ready result. Claude subagent rows open the parent conversation. Antigravity side questions stay visible after they’re answered.

Codex uses its thread link. Claude Desktop metadata maps CLI transcript IDs to the app's `local_` session IDs. Histories that have not been imported open with Claude's resume link. Antigravity uses its local focus API where available. If the app cannot jump to the conversation, Raycast opens Antigravity and copies the session title for its ⌘K search. Opening a session never submits a prompt, answers an approval, or starts a model turn.

One-line updates strip Markdown, skip code and thinking, and cap the first useful sentence at 170 characters. They reflect what the agent reported. A title is shown when the recent log has no suitable prose. Hover the status or use **Copy Work Summary** for the full line. Codex and Claude also offer **Copy Resume Command**.

## Local data and hooks

Discovery reads these files without modifying them:

- Codex: `$CODEX_HOME/state_*.sqlite` (default `~/.codex`) and referenced rollout logs.
- Claude Code: `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl` and nested `subagents/` transcripts and metadata (default `~/.claude`).
- Antigravity: `~/.gemini/{antigravity,antigravity-ide,antigravity-cli}/conversation_summaries.db` and associated local transcripts.
- Linear Workbench: `~/.linear/local-coding-worker/database/worker.db` and `workspaces.json` for session routing, plus the local worker log for child-session closure.

Antigravity daemon metadata in those directories supplies the loopback port and local CSRF token for read-only status requests. The token stays in memory; HTTP proxies and redirects are disabled. The extension never starts or sends messages to an agent. This internal API can change with Antigravity updates.

The installer adds monitoring hooks to `~/.codex/hooks.json`, `~/.claude/settings.json`, and `~/.gemini/config/hooks.json`. It preserves other hooks and follows symlinks when updating settings. It saves backups under `~/.local/share/agent-sessions/backups/`. It is safe to run again. The collector and its harness manifest are copied to `~/.local/share/agent-sessions/` so hooks continue to work if the checkout moves.

Hook state is stored in `~/.local/share/agent-sessions/events.sqlite3`: session ID, provider, project path, status, timestamps, and short excerpts of replies or pending requests. Raycast shows the question or approval description when available. The collector selects user-facing request fields and omits raw commands and other tool arguments from pending approval descriptions. Previews can contain sensitive reply text, project paths and file names. Local transcripts stay on your computer. Optional cloud readers contact Devin and Linear directly, using keys stored in Raycast password preferences.

If you have a source checkout, you can also remove the hooks from the project directory.

```sh
npm run remove-hooks
```

Hook registration is removed; local state and backups remain. Disable/remove the development extension in Raycast separately. Local agent database and transcript formats are internal and may change with agent updates; failures appear in the session list rather than silently hiding other providers.

## Adding a harness

Add its ID and label to [the harness manifest](assets/harnesses.json). Include a `sessionUrl` with an `{id}` placeholder or a `resumeCommand` if the harness supports them. Raycast uses the manifest for filters, labels, and session actions.

Register a local reader in `local_harnesses()` in [the collector](assets/agent_status.py), or a cloud reader in [cloud-harnesses.ts](src/cloud-harnesses.ts). Readers return the shared session fields and map their own lifecycle states to the statuses in [status.ts](src/status.ts). A local registration can also specify its hook config and events. For a nonstandard app launch, add an opener in [session-navigation.ts](src/session-navigation.ts).

## Verification

```sh
npm test
npm run lint
npm run build
```

Tests cover status transitions, questions, hook installation/removal, existing-hook preservation, stale signals, partial logs, provider failures, one-line excerpts, and discovery across all three file formats. For local debugging, `npm run status` prints live session data as JSON. Redact replies, directory paths, IDs, and URLs before sharing any output.

## References

- [Raycast widgets](https://developers.raycast.com/widgets/create-your-first-widget)
- [Widget lifecycle and refresh](https://developers.raycast.com/widgets/lifecycle)
- [Codex hooks](https://learn.chatgpt.com/docs/hooks) and [thread deep links](https://learn.chatgpt.com/docs/reference/commands#deep-links)
- [Claude Code hook reference](https://code.claude.com/docs/en/hooks)
- [Antigravity hook reference](https://antigravity.google/docs/hooks/)
- [iTerm reveal links](https://iterm2.com/documentation-command-selection.html)

## License

[MIT](LICENSE)
