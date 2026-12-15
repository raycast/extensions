# Rex Mission Control

Rex Mission Control is a Raycast extension for Superlogical's Rex terminal/multiplexer.
Skip the scenic route through windows and menus and get in the traffic controller seat with _quick access to_ **Rex Sessions**.
Enjoy the birdseye overview of all the activity across your windows/panes so you can jump to and pilot all your agents and running processes with **Rex Activity**.

## Requirements

- [Rex](https://www.superlogical.com/) installed. On macOS, the extension can launch Rex automatically when you jump to a pane from Activity; on Windows, Rex must already be running for that action.
- If Raycast cannot find the `rex` CLI automatically, set the optional **Rex CLI Path** extension preference to the full path of the executable. Raycast does not load shell profiles, so a `REX_CLI` variable exported from `.zshrc`, `.bashrc`/`.bash_profile`, or `config.fish` will not reach the extension.

## Features

### Rex Sessions (Find and manage sessions)

> NOTE: Highly recommended to assign a hotkey. For instance HYPER+P (for Projects).

Lists sessions on the local Rex host and any configured remote hosts so you can directly select or search and filter by name, then take one of the following actions:

- Open session: Open the selected session in Rex.
- Rename session: Give the existing session a more useful name.
- Close session: This destroys the session, closes its terminal blocks, and terminates programs running in them. Rex means business.
- New session: Enter a name and create a new session with a shell window.
- Refresh Sessions: Reload local and remote sessions.

Each session row displays the hostname Rex advertises (for example, `mac-studio`) instead of a generic “This Mac” label. Remote rows show their configured Rex host label/IP address. If remote hosts cannot be reached, a compact warning is displayed, cleared by a successful refresh.

Use **Toggle Tabs** to show each session’s tabs beneath it. Tab titles use the focused pane’s process name, with the window label as a fallback; the dimmed subtitle shows its working directory with the home directory abbreviated. The focused process icon appears on the left, tinted with the theme's green. Turn on **Default View: Toggle Tabs** in the Rex Sessions preferences to show tabs whenever the command opens. Search matches session and host names, window labels, processes, and paths. Select a tab to open that exact window.

Copy a session name, tab display name, full working-directory path, or process name from the Copy actions; their shortcuts are listed below.

### Rex Activity (See activity across panes)

Rex Activity takes an initial snapshot, applies live `rex events` updates while the view is open, and refreshes from a snapshot as a fallback: every 60 seconds while live updates are connected, or every 10 seconds while they are not. If the event connection is interrupted, it resyncs when it reconnects.

Run Rex Activity to browse pane statuses and foreground processes, with details for the selected pane. Press Enter on an activity to go to that pane in Rex. Before opening the pane, the extension checks for a connected Rex app: on macOS it launches Rex if needed, then opens and focuses the pane; on Windows it shows an error if no Rex app is connected.

Session tab process icons use a wide range of brand logos from Simple Icons. The [Simple Icons](https://simpleicons.org/) package is CC0, but individual icon licenses may differ; brand names and logos remain trademarks of their respective owners.

#### Views

- **Active/Idle** shows sessions with an Active or Idle status and their recognized activity. (This is the default view but can be toggled from the Actions menu).
- **All Sessions** shows all sessions, including those with other or unrecognized statuses.
- Either view can be filtered by All Hosts (default), Online Hosts, or individual servers. Selecting Online Hosts runs a reachability check so it is not constantly polling.

- Activity is grouped by Status Priority by default. Toggle **Group by Session** instead; the action then becomes **Group by Status**.
- Search to filter list by block, session, process, or state.
- **Refresh Activity** to force a refresh of the list. It uses the same shortcut as Refresh Sessions.
- The info panel is hidden by default; toggle it with **Toggle Info Panel**. It shows status text and pane, process, and exit metadata.
- Status icons distinguish Idle (brown mug), Working (green repeat), Done (blue check), Blocked (magenta disabled circle), and Error (red bug). The process icon appears on the left, with the status icon and status text on the right. Use the **Status** preferences in Rex Activity to show the icon, the text, or both.

## Shortcuts

Shortcuts are shown for macOS and Windows.

| Action                             | Shortcut           | Rex Sessions | Rex Activity |
| ---------------------------------- | ------------------ | ------------ | ------------ |
| Open session / go to pane          | Enter / Return     | ✓            | ✓            |
| Rename session                     | ⇧⌘E / Ctrl+Shift+E | ✓            | —            |
| Close session                      | ⌃X / Ctrl+X        | ✓            | —            |
| New session                        | ⇧⌘N / Ctrl+Shift+N | ✓            | —            |
| Refresh                            | ⌘R / Ctrl+R        | ✓            | ✓            |
| Toggle Tabs                        | ⇧⌘T / Ctrl+Shift+T | ✓            | —            |
| Copy session name                  | ⌥⌘C / Alt+Ctrl+C   | ✓            | —            |
| Copy tab name                      | ⌥⌘C / Alt+Ctrl+C   | ✓            | —            |
| Copy path                          | ⌃⌘C / Ctrl+C       | ✓            | —            |
| Copy process                       | ⇧⌘C / Ctrl+Shift+C | ✓            | ✓            |
| Toggle Info Panel                  | ⇧⌘I / Ctrl+Shift+I | —            | ✓            |
| Toggle grouping (Session / Status) | ⇧⌘G / Ctrl+Shift+G | —            | ✓            |

## Screenshots

![Rex Sessions list, showing a name search and the session actions](media/screenshot-1.avif)
_Rex Sessions list, showing a name search and the session actions._

![Rex Sessions with Toggle Tabs expanded](media/screenshot-2.avif)
_Rex Sessions with Toggle Tabs expanded, showing process labels and abbreviated paths._

![Rex Sessions list, showing the copy actions](media/screenshot-3.avif)
_Rex Sessions list, showing the copy name, path and process actions._

![New Session form with the session name field](media/screenshot-4.avif)
_New Session form with the session name field._

![Rex Activity list grouped by status-priority](media/screenshot-5.avif)
_Rex Activity list grouped by status-priority._

![Rex Activity list with Views menu showing Active/Idle, All Sessions, host scopes, and server toggles](media/screenshot-6.avif)
_Rex Activity list with Views menu showing Active/Idle, All Sessions, host scopes, and server toggles._

![Rex Activity list showing All Sessions](media/screenshot-7.avif)
_Rex Activity list showing All Sessions._

![Rex Activity list showing All Sessions, Grouped by Session](media/screenshot-8.avif)
_Rex Activity list showing All Sessions, Grouped by Session._

![Rex Activity list with expanded pane's details](media/screenshot-9.avif)
_Rex Activity list with expanded pane's details._

## Beta disclaimer

Rex by Superlogical is currently in public beta(Mac), alpha(Windows), server-only(Linux). This independent extension is not affiliated with or endorsed by Superlogical. Installing it does not grant access to Rex or private beta rights. You must already have Rex installed. [Sign up by joining the Superlogical mailing list](https://www.superlogical.com/updates/public-testing-beginning).

## Roadmap

> As Rex itself is in beta, it's own roadmap is subject to change. This extension will continue to evolve as the app does but maintaining a discrete goal of not replicating what could be done quicker and richer by necessity within Rex itself.

- Windows support (experimental due to alpha state)
- make available as a Raycast AI tool.
- Add an Activity Status menubar command (unless Rex adds one itself beforehand)
- Add more quick routes to Rex’s built-in and community actions and information.
- Interact more directly with running agents.
- Suggestions are welcome. The roadmap is more useful with your ideas in it!
