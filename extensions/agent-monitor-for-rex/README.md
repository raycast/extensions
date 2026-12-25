# Agent Monitor for Rex

Find local Codex, Claude Code, and Pi agents in [Rex](https://www.superlogical.com/rex) and jump to the pane that needs your approval or reply. This is an unofficial Raycast extension for macOS.

## Get started

1. Install Rex at `/Applications/Rex.app` and open it.
2. Install Agent Monitor for Rex from the Raycast Store.
3. Start an agent in Rex, then run **List Agents** in Raycast.

## Find an agent

- **List Agents** lets you search by agent name, session, pane, or ID. Press Return to focus the selected pane or ⌘R to refresh the list.
- **Jump to Waiting Agent** takes you straight to the only waiting agent. If several agents are waiting, choose one from the list. Assign a hotkey to this command for quick access.
- **Agent Monitor** shows agents waiting for approval or a reply first. Open **Add Widgets** in Raycast to add it. Hover over an icon to see the pane name and ID.

The widget refreshes about every 10 seconds while visible. Its background refresh interval is set to one minute.

## How it works

The extension uses the Rex CLI to read local session and pane names, process information, and status reports. If it can't match a report to the foreground process, it shows **Unknown**. It doesn't read terminal output, send data off your Mac, type into panes, or approve requests.

Before switching panes, the extension checks the target and its status again. If the pane closed or the status changed, refresh the list. If multiple Rex windows are connected, you can choose which one to focus.

## If the list is empty

Make sure Rex is running from `/Applications/Rex.app`, then press ⌘R in **List Agents**. Only panes on your Mac appear in the list.
