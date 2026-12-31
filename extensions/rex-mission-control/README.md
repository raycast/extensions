# Rex Mission Control

A Raycast extension for [Rex](https://www.superlogical.com/rex), Superlogical's terminal and multiplexer. See every session and tab with what its program is doing, jump to the one that needs you, and open projects in their sessions, on this Mac and on your other Rex hosts.

## Requirements

- [Rex](https://www.superlogical.com/rex) for Mac, installed and running. The extension never starts a Rex server by itself; when Rex isn't running it says so.
- The extension finds the `rex` command that Rex installs. If yours lives elsewhere, set **Rex CLI Path** in the extension preferences.
- **Quick New Session** and **Open with Rex** use macOS Automation permissions for Raycast to control **Rex** and **Finder** (`System Settings → Privacy & Security → Automation`).

## Rex Sessions

Lists your sessions the way Rex's sidebar does: one row per session, its tabs indented beneath (which can be toggled off), this Mac first. Each tab shows the icon of its program and the status the program reports to Rex: **Needs you**, **Working** (with progress when the program reports it), **Done**, **Error** (with the program's message and how long it has been that way) or **Idle** (with the time since last activity). Programs such as Claude Code report their status through Rex's [program status protocol](https://www.superlogical.com/rex/docs/build/program-status).

The list is live. It follows Rex's events and changes as tabs open, close, finish or start waiting for you.

Filter by status or host from the dropdown. Search matches the names of sessions, tabs, hosts, programs and folders.

On a tab: **Go to Tab** (↵), **Send Reply** (⇧⌘R), **New Tab** beside it, **New Shell Tab** (⌘T, when a command is set), **Rename Tab** (⌘E) and **Close Tab**. In a split tab whose status comes from one pane, Go to Tab focuses that pane.

On its session: **Go to Session** (↵), **Rename Session**, **New Session** on any host (⇧⌘N) and **Close Session**.

**Send Reply** types an answer into the tab without switching to Rex, and presses Return after it unless you turn that off. **Press Return**, **Press Escape** and **Press Control-C** send a single key. Replies and keys go to the pane the tab's status comes from, or else the pane the tab has focused, on whichever host the session is on.

Also: copy the tab name, folder or session name, **Refresh**, **Hide/Show Tabs** (⇧⌘T) and **Show Details** (⇧⌘I) for the full status message and other fields. **Show Preview** (⇧⌘P) shows up to the last 40 lines of a tab's output in the details, captured again each time the program reports; either one opens its view from no panel or from the other view, and pressing it again closes the panel. The other shortcuts are Raycast's standard ones, shown next to each action in the action panel (⌘K).

A new tab opens in the selected tab's folder. Set **New Tab Commands** in the preferences, such as `claude` or `nvim`, to have it typed into each new tab. With several commands separated by `;;`, such as `claude ;; nvim`, new tabs get the first and the New Session form lets you choose one and edit it for that session. When the command in the form isn't one of yours yet, **Save Command in Preferences** (⌘S) copies your commands with it added and opens the preferences to paste them.

**Rename Session** (⌘⇧E) and **Close Session** (⌃⇧X) can have your own shortcuts: type them in the **Rename Session Shortcut** and **Close Session Shortcut** preferences as modifiers and a key, such as `cmd+opt+r`. Leave one empty to keep the default.

## Rex Projects

Lists the git repos in your projects folders. Choosing one opens a new tab in the project's Rex session, and creates the session first if there isn't one. Projects that already have a session are listed first.

- **New Tab** (↵) opens a tab in the project and types your command into it.
- **Go to Session** (⌘↵) switches to the session without a new tab.
- **New Shell Tab** (⌘T) opens a plain shell, when a command is set.

Projects are folders with a `.git` directory directly inside your projects folders; git worktrees are left out. With no folders set, it uses whichever of `~/Code`, `~/Projects`, `~/Developer`, `~/dev`, `~/src`, `~/repos`, `~/git`, `~/GitHub`, `~/Documents/GitHub` and `~/workspace` exist. A project's session is the session named after the project, or else a session whose terminals are all inside the project's folder.

## New Session and New Tab

A session is a group of tabs, listed in Rex's sidebar; a tab is a terminal inside it. **New Session** opens the New Session form from Raycast's root search: name the session, or leave the name empty and Rex picks one, and choose this Mac or another host. The name can also be typed in root search, before opening the command. A session on this Mac starts in the folder you choose, or in a new folder named after the session; set **New Session Folder** in the preferences to change where that is. Turn on **New Session Name** in the preferences to have the form refuse a name that another session on the same host already has. **New Tab** opens a tab in the session you choose, on any host, with the first of your New Tab Commands typed into it.

## Quick New Session and Open with Rex

**Quick New Session** is a no-view command that immediately creates and focuses a Rex session on this Mac without opening the form. Pass an optional **Session Name** inline argument, or leave it empty to let Rex choose one.

**Open with Rex** is a no-view command that opens Finder locations in Rex:

- Selected files resolve to their parent folder, and multi-selections are deduplicated while preserving order.
- If nothing is selected (or Finder is not frontmost), it falls back to the frontmost Finder window's folder.
- If Finder is not running or has no open window, it opens your home folder (`~`).
- Use the **Open In** preference to choose between **New Tab (Current Session)** (default) and **New Session**.

## Search Rex Session Output

Search what was typed and printed in every terminal on this Mac: the screen and the newest 256 KB of each pane's scrollback. Matches are grouped by session with the lines around them, and `↵` goes to the pane.

## Change Theme

Shows Rex's built-in themes as previews in their own colors. Choose Light Theme or Dark Theme to see the themes of that kind, then press Enter to switch Rex to one. It starts on the appearance Rex shows now. Rex must be open on this Mac with **Remote Control** turned on in Rex › Settings › General.

## Add Remote Host

Adds another computer's Rex server as a host. Enter a name and one or more addresses, such as a hostname, a Tailscale name (`studio.tailnet.ts.net`) or `address:port`; Rex tries each address in turn. Or paste a `rex://pair` link from the other computer's Rex, and Rex opens it to pair: check that the six-digit code matches on both. Pairing links need Rex's experimental Use Superlogical Networking setting, under Settings › Developer. After adding the host, the command checks whether Rex answers there and says so. Rex must be running on the other computer. The host is saved to your Rex home, so every device that follows the same home sees it, and Rex Sessions lists it while open.

## Rex Doctor

Run Rex Doctor when Rex Sessions can't list your sessions. It checks, in order, that the Rex app is installed, that the extension can find and run the Rex CLI, that the Rex server is running, that this Mac's Rex app is connected to it, and whether each remote host answers. Each check is a row, with a green, orange or red status icon, or gray when an earlier check failed and it was skipped. Select a row that failed and press Enter to apply its fix, when it has one: Download Rex, Copy Brew Install Command, Open in App Store, Open Rex or Set Rex CLI Path. Copy Report copies the results as plain text for a bug report.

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
- Interact with different block types besides terminals as they become available.
- Suggestions welcome!
