# Clockify Changelog

## [Future timer times] - {PR_MERGE_DATE}

- Set start and end times up to 30 minutes ahead when starting a timer, adding a time entry or using Stop Timer At.
- Before a scheduled timer starts, Enter opens “Stop Timer at…” so you can choose an end time after the start. “Open Website” becomes the second action. The menu bar also opens the stop-time form. Once the timer starts, Enter stops it immediately.

## [Reduce menu bar data usage while no timer is running] - 2026-09-22

- The menu bar no longer refetches the full time entry list every 10 seconds while no timer is running. That request returns 500 hydrated entries — roughly 1.2MB — so keeping the five-item "Recent Timers" list up to date cost in the order of 450MB per hour. It is now refreshed at most every 10 minutes, or as soon as the "Time Tracking" command reloads it. The list still appears immediately from cache, so there is no visible change.
- Fixed an entry started from the menu bar's "Recent Timers" showing without its project name or colour. Clockify does not return the project on the response to creating an entry, so the project is now filled in from the already-cached copy before the entry is stored.

## [Fix stale menu bar state and menu bar actions doing nothing] - 2026-09-19

- The menu bar now reflects timers started or stopped outside the extension, such as in the Clockify web app. It previously determined the running timer from a local cache that could not see those changes, so a timer started elsewhere took two refresh cycles to appear, and one stopped elsewhere could keep counting up indefinitely. The running timer is now read from Clockify on each refresh, so it updates within one 10-second refresh interval.
- Fixed "Stop Timer" and the recent-timer restarts in the menu bar silently doing nothing. Menu bar commands run in the background, where the Toast API is unavailable and throws; as both actions began by showing a toast, they aborted before the request was ever sent.
- Fixed the menu bar title briefly flashing "No Timer" every 10 seconds while a timer was running.
- The running timer is no longer offered among the restartable "Recent Timers".

## [Fix time entries always being created as non-billable] - 2026-09-09

- Time entries now follow the project's "billable by default" setting instead of always being created as non-billable. Clockify treats an absent `billable` field as `false` rather than inheriting it from the project, so the value is now sent explicitly.
- Applies to starting a new timer, restarting a recent entry, and adding a completed entry with "Add Time Entry".

## [Fix requests being sent to an undefined workspace] - 2026-09-09

- Fixed commands failing with "User doesn't belong to Workspace" and "Timer could not be started" when the stored workspace id was missing. The id is now resolved and repaired on demand rather than read straight from `LocalStorage`, which can drop a key when several values are written concurrently.
- Fixed the menu bar command being unable to recover from that state on its own, as it never bootstrapped the workspace id itself.
- Added a fallback to the active workspace, and then to the first available workspace, for accounts where Clockify returns no default workspace.
- Hardened API key validation so an unset key shows the invalid-key screen instead of failing to render.
- The "Timer could not be started" toast now reports the reason returned by Clockify.

## [Fix project selection resetting and timer failing to start] - 2026-09-08

- Fixed the project dropdown resetting to the first project on every selection in both "Start New Timer" and "Add Time Entry".
- Fixed "Timer could not be started" caused by the selected project never reaching the form values.
- Fixed the resulting loop of task requests, which triggered Clockify rate limiting (HTTP 429).

## [Fix cached workspace data] - 2026-05-15

- Fixed cached projects, tags, and tasks falling back incorrectly when Clockify returns no data.

## [Enhanced Menu Bar Features] - 2026-04-10

- Added quick timer restart from up to 5 recent unique entries when no timer is active
- Added today's total tracked time display per project while a timer is running
- Updated time interval type to support active timers

## [Add menu bar timer] - 2026-01-16

- Added a menu bar command that shows the current timer counting up.
- Allows stopping the timer directly from the menu bar.
- Menu bar timer automatically updates when a timer is started or stopped from other menus.
- Fixed timer display to update properly even when the menu bar is not focused.
- Updated the menu bar timer to use a monospace font for better readability.

## [Time Entry Management] - 2026-01-14

- Add "Stop Timer at" action to stop running timer at a specific past time
- Add "Add Time Entry" to create completed entries with start and end times
- Add optional start time field when starting new timers
- Fix API request format to use top-level start/end fields per Clockify API spec

## [Select Tag During Start + Modernize] - 2025-08-18

- `Action` to `openExtensionPreferences` in invalid token view
- Add `placeholder`s to API Key & Description
- Add `icon`s to Start,Stop
- Allow selecting a Tag during timer start (ref: [Issue #18009](https://github.com/raycast/extensions/issues/18009))
- Allow toggling Tag visibility
- Make some `types` more precise
- Modernize to use latest Raycast `eslint.config.js`

## [Autofocus description field] - 2025-05-13

- Autofocus description field in "Start New Timer" view.

## [Fix description requirement] - 2025-04-11

- Made description on new tasks optional.

## [Update] - 2024-11-11

- Add selection for different clockify regions
- https://clockify.me/help/getting-started/data-regions

## [Update] - 2024-07-16

- Select tasks for projects when starting timer
- Do not suggest archived projects

## [Update] - 2024-05-17

- Added an action to open clockify in the browser

## [Update] - 2023-02-10

- Billable is now following the project instead of always being on
