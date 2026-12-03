# Rex

Open your projects in [Rex](https://www.superlogical.com/rex) from Raycast, and jump to any tab in any session.

It works like the Raycast extensions for Visual Studio Code, Cursor and Ghostty, but for Rex: search your projects and open one, or search your open tabs and go to one.

**Search Projects** lists the git repos in your projects folders. Choosing one opens a new tab in the project's Rex session, and creates the session first if there isn't one. Projects that already have a session are listed first.

- **New Tab** (↵) opens a tab in the project and types your command into it, such as `claude` or `nvim`.
- **Go to Session** (⌘↵) switches to the session without a new tab.
- **New Shell Tab** (⌘T) opens a plain shell, when a command is set.

**Search Sessions** lists every tab in every session, on this Mac and on your other Rex hosts, with what its program is doing: Needs you, Working, Done or Error, as programs such as Claude Code report it to Rex. Filter by status or machine from the dropdown; the list refreshes while it is open.

- **Go to Tab** (↵) switches Rex to the tab.
- **New Tab** (⌘N) opens a tab in the same session and folder, with your command.
- **Close Tab** (⌃X) closes it, after asking.

## How it finds things

- **Projects** are folders with a `.git` directory directly inside your projects folders. Git worktrees are left out. With no folders set, it uses whichever of `~/Code`, `~/Projects`, `~/Developer`, `~/dev`, `~/src`, `~/repos`, `~/git`, `~/GitHub`, `~/Documents/GitHub` and `~/workspace` exist. If none has a repo, the list says where it looked and links to the preference.
- **A project's session** is the session named after the project, or else a session whose terminals are all inside the project's folder. New sessions are named after the folder.
- **Other hosts**: projects on the machines in `rex hosts` are listed too, from the same folders on each machine. They open on that machine, shown in this Mac's Rex app.

## Setup

Nothing to configure in Rex: the extension brings its own scripts and runs them with `rex do`. Rex must be running. To switch the Rex app to the project automatically, turn on **Remote Control** in Rex's Settings › General. Without it the tab still opens, and the extension brings Rex to the front.

## Other Rex extensions

[Rex Mission Control](https://www.raycast.com/jasonshanks/rex-mission-control) takes a different approach. It is built around sessions: pick a session and enter it, create, rename and close sessions, and follow agent activity live as it happens. This extension is built around projects and tabs: open a project, or go straight to the tab whose agent needs you. Both are worth a try, and they work fine side by side.
