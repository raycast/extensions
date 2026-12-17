# Rex Mission Control

A Raycast extension for [Rex](https://www.superlogical.com/rex), Superlogical's terminal and multiplexer. See every session and tab with what its program is doing, jump to the one that needs you, and open projects in their sessions, on this Mac and on your other Rex hosts.

## Requirements

- [Rex](https://www.superlogical.com/rex) for Mac, installed and running. The extension never starts a Rex server by itself; when Rex isn't running it says so.
- The extension finds the `rex` command that Rex installs. If yours lives elsewhere, set **Rex CLI Path** in the extension preferences.
- To switch the Rex app to a tab automatically, turn on **Remote Control** in Rex's Settings › General. Without it the tab still opens and Rex comes to the front, with a note on how to turn it on.

## Rex Sessions

Lists your sessions the way Rex's sidebar does: one section per session, its tabs beneath (which can be toggled off), this Mac first. Each tab shows the icon of its program and the status the program reports to Rex: **Needs you**, **Working** (with progress when the program reports it), **Done**, **Error** (with the program's message and how long it has been that way) or **Idle** (with the time since last activity). Programs such as Claude Code report their status through Rex's [program status protocol](https://www.superlogical.com/rex/docs/build/program-status).

The list is live. It follows Rex's events and changes as tabs open, close, finish or start waiting for you.

Filter by status or host from the dropdown. Search matches the names of sessions, tabs, hosts, programs and folders.

On a tab: **Go to Tab** (↵), **New Tab** beside it, **New Shell Tab** (⌘T, when a command is set) and **Close Tab**. In a split tab whose status comes from one pane, Go to Tab focuses that pane.

On its session: **Go to Session** (↵), **Rename Session**, **New Session** on any host (⇧⌘N) and **Close Session**.

Also: copy the tab name, folder or session name, **Refresh**, **Hide/Show Tabs** (⇧⌘T) and **Show Details** (⇧⌘I) for the full status message. The other shortcuts are Raycast's standard ones, shown next to each action in the action panel (⌘K).

A new tab opens in the selected tab's folder. Set **New Tab Command** in the preferences, such as `claude` or `nvim`, to have it typed into each new tab.

## Rex Projects

Lists the git repos in your projects folders. Choosing one opens a new tab in the project's Rex session, and creates the session first if there isn't one. Projects that already have a session are listed first.

- **New Tab** (↵) opens a tab in the project and types your command into it.
- **Go to Session** (⌘↵) switches to the session without a new tab.
- **New Shell Tab** (⌘T) opens a plain shell, when a command is set.

Projects are folders with a `.git` directory directly inside your projects folders; git worktrees are left out. With no folders set, it uses whichever of `~/Code`, `~/Projects`, `~/Developer`, `~/dev`, `~/src`, `~/repos`, `~/git`, `~/GitHub`, `~/Documents/GitHub` and `~/workspace` exist. A project's session is the session named after the project, or else a session whose terminals are all inside the project's folder.

## Rex Needs You widget

Add it to Root Search to see the tabs that need you, failed or are done, on this Mac and your other hosts, the most pressing first. Click one to go to it. When nothing needs you, it shows how many tabs are working.

It refreshes every 15 seconds while it's showing, and every minute otherwise. A refresh takes at most 10 seconds: a host that can't be reached, or hasn't answered by then, is left out.

## Other hosts

Sessions and projects on the hosts in `rex hosts` are listed too, and open in this Mac's Rex app. A host that can't be reached is listed as not connected and tried again, less often the longer it stays away. Hosts you add or remove in Rex appear and disappear while the list is open. Turn **Other Hosts** off in the preferences to list this Mac only.

## Icons

Program icons come from [Simple Icons](https://simpleicons.org/). The package is CC0, but individual icon licenses may differ; brand names and logos remain trademarks of their owners.

## Disclaimer

This independent extension is not affiliated with or endorsed by Superlogical.

## Roadmap

- Windows support. Rex is currently in early access alpha (Windows).
- Raycast AI tool.
- Add an Activity Status menubar command (unless Rex adds one itself beforehand)
- Provide quick response to running processes or agents in need of reply.
- Interact with different block types besides terminals as they become available.
- Suggestions welcome!
