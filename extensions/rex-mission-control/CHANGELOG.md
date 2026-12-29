# Rex Mission Control Changelog

## [Quick New Session and Open with Rex] - {PR_MERGE_DATE}

- Add **Quick New Session**, a no-view command to immediately create and focus a Rex session on this Mac with an optional inline session name.
- Add **Open with Rex**, a no-view command to open selected Finder items (mapping files to their parent folder and deduplicating multi-selections), the frontmost Finder window's folder, or your home folder (`~`) in Rex as new tabs or new sessions.

## [Session Rows, Details Preview, and Fixes] - 2026-12-24

- Show sessions as rows with the session icon when tabs are shown too, so session names look the same in both views, with their tabs indented beneath.
- Show session details in both views, with each status's tab count, programs and folders, and show tab details as fields, adding App and Path.
- Add Show Preview (⇧⌘P) to show a tab's latest output in the right panel; it and Show Details (⇧⌘I) each open their view from no panel or the other view, and close the panel when pressed again.
- Use the extension icon for every command, replacing the separate Rex Doctor, New Session, New Tab, Add Remote Host and Change Theme icons.
- Switch to the opened session or tab when Rex was running with no window open, instead of only reopening Rex.
- Match projects to the session named exactly after them, and ignore loose name matches that more than one project could claim, so Rex Projects no longer opens another repo's session.
- Keep a pane's last known status when Rex briefly fails to report it, so Needs You badges and filter counts don't disappear; Rex Sessions shows an Out of Date row for that host until it reads again.

## [Custom Shortcuts for Rename and Close Session] - 2026-12-21

- Replace the Keyboard Shortcuts preference with **Rename Session Shortcut** and **Close Session Shortcut**: type your own, such as `cmd+opt+r`, or leave them empty for the defaults (`⌘⇧E` and `⌃⇧X`).

## [Session Folders, Command Presets, and Search Rex Session Output] - 2026-12-20

- New Session takes the session name from root search.
- New sessions on this Mac start in a folder you choose in the New Session form, or in a new folder named after the session. Add New Session Folder preferences for where that is and whether a new folder is the default.
- New Tab Command is now New Tab Commands: several commands separated by `;;`. New tabs, the New Tab command and Rex Projects use the first; a single command works as before. The New Session form has a Command dropdown with them, the first selected, then Custom… and None, and the chosen command can be edited for that one session. Save Command in Preferences copies the list with a typed command added and opens the preferences to paste it.
- Add a New Session Name preference that has the New Session form refuse a name another session on the same host already has.
- Add a Keyboard Shortcuts preference with Tmux Sessioner's keys, for people coming from that extension: `⌘⌥R` renames a session and `⌘⌥X` closes it.
- Add a Search Rex Session Output command that searches the screen and scrollback of every terminal on this Mac and goes to the pane of the chosen match.

## [Change Theme Fix] - 2026-12-19

- Change Theme shows only light themes or only dark themes, depending on the one you're choosing. Picking a theme of the other kind used to fail.

## [Rex Needs You Widget] - 2026-12-18

- Add the Rex Needs You widget for Root Search: the tabs on every host that need you, failed or are done, with a click to go to each.

## [Send Reply, Rex Doctor, and New Commands] - 2026-12-17

- Add Send Reply to tabs in Rex Sessions, to answer a program without switching to Rex.
- Add Press Return, Press Escape and Press Control-C, which send one key to a tab.
- Show the last 40 lines of the tab's output in Show Details.
- Add Rename Tab.
- Add Rex Doctor, which checks that the Rex app, CLI and server are set up and offers a fix where it has one: download Rex, copy the Homebrew install command, open Rex or set the Rex CLI Path. Rex Sessions offers it when it can't list sessions.
- Add New Session, New Tab and Change Theme commands. Change Theme previews Rex's themes and sets the light or dark one, starting on the appearance Rex shows now.
- Add an Add Remote Host command, which takes an address or a `rex://pair` pairing link.
- Rex Doctor also checks whether each remote host answers.
- Go to Tab switches Rex to the tab through a `rex://session` link, so Remote Control no longer needs to be on.
- Use one icon for sessions and one for tabs in every action menu.

## [One Live View of Sessions and Tabs] - 2026-12-16

- Rex Sessions now displays tabs within sessions by default (toggle still available in Filter menu and Raycast settings defaults). Rex status now included in right accessories and filter options, replacing the previously separate Rex Activity command.
- Rex Activity is now part of Rex Sessions: a hotkey or alias set on Rex Activity needs to be reassigned to Rex Sessions.
- The list updates live from Rex's events, on this Mac and other hosts.
- Add Rex Projects: find a git repo in your projects folders and open a tab in its Rex session, creating the session if needed, on this Mac or another host.
- Sessions on another host open in this Mac's Rex app, also when several Rex apps are connected to that host.
- Never start a Rex server in the background; say so when Rex isn't running.
- Changed shortcuts: `⌃X` now closes the selected tab and Close Session is `⌃⇧X`. Copy Session Name is `⌘⇧C` (was `⌘⌥C`, now Copy Tab Name) and Copy Path is now Copy Folder, still on `⌘⌃C`. `⌘↵` on a tab is New Tab (was Refresh, still on `⌘R`). Copy Process is gone.
- Tabs whose program was active and has gone quiet show Idle, with how long since it was last active, and the status filter has Idle to match Rex's count.
- Rex Sessions search and filter: Update search text, icons and filter results for better clarity.
- macOS only.

## [Tab Icons, Status Preferences, and Fixes] - 2026-12-03

- Show session tab process icons on the left in the theme's green, replacing the `↳` prefix with a one-space indent, and scale the OpenCode icon to match the others.
- Add a Default View preference to open Rex Sessions with tabs shown.
- Show cached session tabs straight away and update each session's tabs as it loads.
- Stop session tabs briefly showing an old process when Rex Sessions refreshes.
- Show the process icon on the left in Rex Activity with the status on the right, and add Status preferences to show the status icon, text, or both.
- Harden Rex Activity live sync and speed up loading: search sessions by host name, time out stuck Rex CLI calls after 30 seconds, show an error with Try Again instead of an empty list when loading fails, and refresh less often while live updates are connected.
- Open sessions on macOS when Rex is running with no window open by reopening Rex and retrying.
- Replace the extension icon with a new Rex Mission Control design to avoid confusion with the Rex app.
- Update all screenshots with new design and features.

## [Initial Version] - 2026-12-03

- Find, search, create, rename, open, and close Rex sessions.
- Browse pane activity and focus the selected pane in Rex.
- Filter activity by status, session, and host, with macOS and Windows support.
- List local sessions under Rex’s advertised hostname and remote sessions under their configured Rex host label.
- Warn about unreachable remote hosts without hiding the rest of the session list; the warning clears after a successful refresh.
- Keep Rex Activity current while the view is open, including a resync after reconnect.
- Add Mac/Win keyboard shortcuts for most of the actions.
- Launch Rex on macOS when going to a pane and no Rex app is connected; show a clear error on Windows instead.
- Browse and open session tabs with copy shortcuts; use live Activity updates, status icons, an info panel, grouping, and process-copy actions; ignore stale Rex app clients when opening panes.
- Show native app icons for `.app` session tabs, Simple Icons for matched CLI processes, and a terminal fallback for others, with a broader set of brand icons available.
- Restore status-based Raycast icons in Rex Activity and show the process icon before the status pill.
- Use a `↳` prefix on session tabs and show right-side process icons using simple-icons.
