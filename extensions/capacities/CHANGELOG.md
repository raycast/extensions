# Capacities Changelog

## [Revert Open Space switcher] - {PR_MERGE_DATE}

- Revert the native space switcher for Open Space. It did not confirm the selected space and fell back to the deep link after a delay, so Open Space again opens the space directly.
- The proper fix should be on the Capacities resolver side, so a space link honors Settings → Editor → "When this space opens".

## [Open Space respects "Where I left off"] - 2026-12-08

- Open Space on macOS uses Capacities' native switcher when it can confirm the selected space, so Settings → Editor → "When this space opens" can be honored. If the switcher cannot confirm the match, Open Space uses the existing space deep link.

## [Fix README links] - 2026-11-27

- Fix the task-management and FAQ links and the tip block, and link the Capacities docs guide.

## [Return to root search after capturing] - 2026-09-03

- Fixed the Create Task, Save Weblink and Save to Daily Note commands leaving the form on the navigation stack after a successful save, so reopening Raycast returned to the filled-in form instead of the root search.
- Replaced the redundant `showHUD` + `closeMainWindow` pair with a single `showHUD(..., { clearRootSearch: true, popToRootType: PopToRootType.Immediate })` call.

## [Add Deadline to Create Task] - 2026-07-21

- Add "Deadline" date picker to the Create Task command, mirroring Capacities' native two-date task creation (Date + Deadline).

## [Fix space dropdown selection] - 2026-05-20

- Fixed space dropdown selection in the task, weblink, and daily note commands.

## [Version 2.0.1] - 2026-01-09

- Fix: Space selection for task, weblink and save to daily note.

## [Version 2.0.0] - 2025-12-16

- Offline support: The Raycast extension now communicates with the Capacities desktop app via a communication token. This means you can use the extension even if you're offline.
- Create Task: You can now create tasks in Capacities from Raycast.
- Search Details: The search results now show the details of the content in a more readable format.
- Better Open Behavior: "Open in App" as default action for opening content in Capacities, "Open in Browser" as fallback action.

## [Maintenance + Windows Support] - 2025-11-07

- add Windows Support (no App actions) (ref: [Issue #21353](https://github.com/raycast/extensions/issues/21353), [Issue #22647](https://github.com/raycast/extensions/issues/22647))
- in `Create Weblink` toasts show progress
- in `Save Daily Note` toasts show progress
- chore: replace axios with fetch
- modernize to use latest configuration

## [Enhancements] - 2024-10-25

- in `Save Daily Note` you can choose whether to append timestamp or not
- in `Save Daily Note` show Error view when Store fails to load
- in `Search Content` show Error view when Store fails to load

## [Initial Version] - 2024-02-27
