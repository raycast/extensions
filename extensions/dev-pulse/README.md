# Dev Pulse

Three Root Search widgets for day-to-day development on macOS.

## Repo Pulse

Lists the git repos directly inside your projects folder and shows what's pending in each:

- `±14`: files modified, staged or untracked
- `↑2`: commits not pushed
- `↓1`: commits behind the remote (as of your last `git fetch`; the widget never fetches)

A green check means nothing to commit or push. The branch name is shown when it isn't `main` or `master`. Click a repo to open it in the app you pick in the widget's settings (Finder by default), or open it in Terminal from the action panel.

**Setup:** choose your projects folder (for example `~/Developer`) the first time you add the widget.

## Dev Ports

Shows processes listening on local TCP ports (1024 and above by default) with the project folder they run from. Apps and system services, whose working folder is `/`, are hidden unless you turn on **System Listeners**.

- Green dot: reachable only from this Mac. Orange dot: listening on all interfaces.
- Click a port to open it in the browser, or set **Click a Port To** to **Stop Process** to stop it with one click.
- The card's action panel has **Stop Process** for each port and **Stop All**.
- Stopping sends `SIGTERM` and asks for confirmation first, unless you turn that off.

## Claude Code Usage

Reads Claude Code's local session logs (`~/.claude/projects`) and shows:

- **Today:** input, cache-write and output tokens. The ring compares today with your busiest day in the last 14 days.
- **Output Today:** tokens Claude generated, thinking included.
- **Last 7 Days:** the same total as Today, over the last 7 days.
- **Sessions Today:** sessions with activity today. Its tooltip shows cache-read tokens, which aren't counted above.

These are token counts from your own machine. They aren't costs, and they don't show your plan's remaining limits. Nothing is sent anywhere.
