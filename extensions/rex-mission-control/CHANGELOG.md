# Rex Mission Control Changelog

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
- Restore status-based Raycast icons in Rex Activity, show the process icon on the left and the status on the right, and add Status preferences to show the status icon, text, or both.
- Use a `↳` prefix on session tabs and show right-side process icons using simple-icons.

## [FIXES] - {PR_MERGE_DATE}

- Open sessions on macOS when Rex is running with no window open by reopening Rex and retrying.
- Replace the extension icon with a new Rex Mission Control design to avoid confusion with the Rex app.

## [ENHANCEMENTS] - {PR_MERGE_DATE}

- Harden Rex Activity live sync and speed up loading: search sessions by host name, time out stuck Rex CLI calls after 30 seconds, show an error with Try Again instead of an empty list when loading fails, and refresh less often while live updates are connected.
- Stop session tabs briefly showing an old process when Rex Sessions refreshes.
