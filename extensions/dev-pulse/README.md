# Dev Pulse

Three Root Search widgets for day-to-day development on macOS.

![Claude Code Usage and Repo Pulse widgets in Raycast](media/claude-usage-and-repo-pulse.png)

![Dev Ports and Claude Code Usage widgets in Raycast](media/dev-ports-and-claude-usage.png)

## Repo Pulse

Lists the git repos directly inside your projects folder and shows what's pending in each:

- `±14`: files modified, staged or untracked (every untracked file counts, not just its folder)
- `↑2`: commits not pushed
- `↓1`: commits behind the remote (as of your last `git fetch`; the widget never fetches)

A green check means nothing to commit or push. A red `scan failed` means `git status` didn't work for that repo; hover it for the error. The branch name is shown when it isn't `main` or `master`. Click a repo to open it in the app you pick in the widget's settings (Finder by default), or open it in Terminal from the action panel.

**Setup:** choose your projects folder (for example `~/Developer`) the first time you add the widget.

## Dev Ports

Shows processes listening on local TCP ports (1024 and above by default) with the project folder they run from. Apps and system services, whose working folder is `/`, are hidden unless you turn on **System Listeners**.

- Green dot: reachable only from this Mac. Orange dot: listening on all interfaces, or on one specific address (links then use that address).
- Click a port to open it in the browser, or set **Click a Port To** to **Stop Process** to stop it with one click.
- The card's action panel has **Stop Process** for each port and **Stop All**.
- Stopping asks for confirmation first, unless you turn that off. It checks that the process still owns the port, sends `SIGTERM`, and waits up to 3 seconds to confirm the port is free before reporting it stopped.

## Claude Code Usage

Reads Claude Code's local session logs (`~/.claude/projects`) and shows:

- **Today:** input, cache-write and output tokens. The ring compares today with your busiest day in the last 14 days.
- **Output Today:** tokens Claude generated, thinking included.
- **Last 7 Days:** the same total as Today, over the last 7 days.
- **Sessions Today:** sessions with activity today. Its tooltip shows cache-read tokens, which aren't counted above.

These are token counts from your own machine. They aren't costs, and they don't show your plan's remaining limits. Nothing is sent anywhere.
