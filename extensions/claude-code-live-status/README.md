# Claude Code Live Status

A widget for Raycast's Root Search that shows what your Claude Code sessions are doing right now.

![The widget in Root Search with sample sessions](media/all-states.png)

- **Orange:** needs you. The row shows the question, or what the permission is for when Claude Code makes that clear.
- **Green:** finished, and you haven't looked at it yet.
- **Blue:** working, with the current step.

Click a row to open the session. There are no hooks to install and nothing to connect.

## Set Up

1. Open **Manage Widgets** in Raycast.
2. Click **Claude Code Sessions**, then **Done**.

The widget updates live while Raycast is open. A wider card shows more sessions, and the ones that need you always come first.

## What It Covers

| Where the session runs | What a click does |
| --- | --- |
| Claude desktop app, Code tab | Opens that session |
| Terminal or code editor | Brings the app to the front; you pick the tab |
| tmux or a detached terminal | Tells you there is no window to open |

Archived and scheduled sessions of the desktop app, SDK runs and scripts are left out.

A finished session leaves the list once you open it in the desktop app. A terminal doesn't record what you have looked at, so its finished sessions leave after an hour, or when you choose **Mark as Seen**.

## Settings

- **Idle Sessions:** also list open sessions where nothing is happening.
- **Claude Code Folder:** only needed if you set `CLAUDE_CONFIG_DIR`.

## Privacy

The extension only reads files that Claude Code and the Claude desktop app already keep on your Mac. It never changes them and makes no network requests. Raycast stores the last card and a short excerpt of each running session in its local cache.

These files aren't a documented interface, so a Claude update can change them. If the widget shows something wrong, please report it.

This is an unofficial extension and isn't affiliated with Anthropic.
