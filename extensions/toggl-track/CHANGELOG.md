# Toggl Track Changelog

## [Save defaults for new time entries] - {PR_MERGE_DATE}

- Use Save as Defaults in the new time entry form to prefill future entries in that workspace. Clear Defaults removes the saved values. Starting a timer still requires submitting the form.

## [Timer actions] - 2026-12-29

- On Windows, press Ctrl+Enter to resume a time entry and keep your search. Enter still resumes and clears the search.
- Get guidance when the menu bar cannot open Start/Stop Time Entry.

## [Quickstop Timer] - 2026-09-16

- Added a "Quickstop Timer" command that stops the running time entry with no UI, so it can be bound to a global hotkey
- In Low Data Mode the command confirms the running entry against the API before stopping, so it never acts on a stale cached timer

## [Back-date a New Timer] - 2026-09-13

- Added a "Start Time" option to the new time entry form to start a timer as of 5, 10 or 15 minutes ago, or a custom number of minutes, for when you remember to start tracking after you began working

## [Fix Negative Running Durations] - 2026-09-13

- Clamped elapsed-time calculations for the running entry to zero, so a start time in the future no longer renders a garbled negative duration in the list and menu bar, or subtracts from today's total

## [Fix Duplicate Billable Checkbox] - 2026-09-11

- Fixed two `Billable` checkboxes rendering with the same `billable` form ID when a billable project is selected in a premium workspace — they are now a single checkbox, shown whenever either condition applies

## [Show total duration of current project] - 2026-06-18

- In the menu bar, show the total time of all time entries of the current project in addition to the total time of all entries.

## [Quickstart New Timer] - 2026-06-17

- Add a "Quickstart New Timer" command that opens the new time entry form directly, skipping the recent-entries list — assign it a global hotkey to start a timer from anywhere with one keystroke. On submit, Raycast closes immediately.

## [Bug Fixes] - 2026-05-15

- Fixed "Resume Time Entry" on recent entries: use `Action` with `onAction` instead of `Action.SubmitForm`, which is for form submission and was incorrect in the list action panel

## [Fix] - 2026-04-17

- Clarified Low Data Mode documentation in README — activation takes effect on next command launch, and framed sync behavior as a user contract (up to 1 hour delay) rather than implementation details

## [New Feature] - 2026-04-16

- Add Low Data Mode for free-tier users: serves reads from local cache with hourly auto-sync (3 requests/hour), leaving 27 requests/hour for active use
- Add manual sync action (Cmd+Shift+R) to force-refresh cached data on demand

## [Bug Fixes] - 2026-04-15

- Consolidated 5 parallel resource API calls into a single `/me?with_related_data=true` bootstrap request, reducing API usage from 5 calls to 1 when opening time entry forms
- Reduced Menu Bar background refresh interval from 3 minutes to 10 minutes to further reduce API consumption for free-tier users (30 calls/hour limit)
- Added optimistic caching for the running time entry after start/stop actions, eliminating a redundant API call per timer interaction

## [New Feature] - 2026-03-10

- Add optional Script Triggers preferences to run local shell scripts when a timer starts, stops, or is fetched, enabling integration with tools like Sketchybar or Hammerspoon without independent API polling

## [Bug Fixes] - 2026-02-23

- Reduced Menu Bar background refresh interval from 10 seconds to 3 minutes to prevent API rate limit exhaustion (240 calls/hour limit)
- Changed default cache TTL from 0 to 30 seconds to reduce redundant API calls for project/client/tag data

## [Bug Fixes] - 2026-01-05

- Fixed `Toast` causing error when MenuBar refreshed (ref: [Issue #23821](https://github.com/raycast/extensions/issues/23821))
- Modernized extension to use latest Raycast API

## [Enhancements] - 2025-11-24

- Add Windows support
- Fixed stopping running time entry shortcut issue
- Add ability to cache API responses to support users on free tier that have lower rate limits

## [Enhancements] - 2025-04-23

- Add preferences to select the history lookback window

## [Enhancements] - 2025-03-17

- Add preferences to show/hide clients, projects, tasks, and tags in the time entry form

## [New Feature] - 2025-02-05

- Add ability to update time entry start and stop date
- Add ability to change the start time for a running time entry

## [New Feature] - 2025-12-12

- Add shortcut to "Create Similar Time Entry"

## [New Feature] - 2024-12-09

- Add "Update Time Entry" command to update time entries
- Add ability to update time entry action from the list

## [New Feature] - 2024-10-07

- Add ability to create task for time entry form

## [Bug Fixes] - 2024-08-20

- Remove seconds from optional timer in the Menu Bar, as it only updates every 10 seconds.

## [Bug Fixes] - 2024-08-02

- Resolve issue when stopping a running time entry doesn't work.

## [Bug Fixes] - 2024-07-31

- Do not show currently running time entry in the recent time entries list
- Fix running time entries not showing project details
- Fix no clients, projects, tasks on create new time entry form, if there is no selected workspace

## [New Feature] - 2024-07-29

- Add ability to view, start, or stop existing time entries from the Menu Bar

## [Enhancements] - 2024-07-29

- Add ability to set billable in new entry form
- Add ability to delete entry from list

## [Enhancements] - 2024-05-27

- Prettier sort imports
- Absolute paths in imports

## [Enhancements] - 2024-05-17

- Add ability to prefill form of new entry with actual selected entry

## [Bug Fixes] - 2024-03-25

- Fix time entries refresh

## [Enhancements] - 2024-03-06

- Add workspace and project fields to time entry form.

## [Enhancements] - 2024-02-27

- Show tags, project, and client on time entries.

## [Bug Fixes] - 2024-02-21

- Update the `project` from in `CreateTimeEntryFrom` when projects are changed.
- Fix list item accessory for time entries' projects.

## [New Feature] - 2024-01-16

- Adds a new `Manage Tags` command.
- Adds a new `Manage Projects` command.
- Adds a new `Manage Clients` command.
- Adds a new `View Projects` command.

## [Enhancements] - 2024-01-16

- Rename main command to "Start/Stop Time Entry".
- Remove projects from list view.

## [Bug Fixes] - 2024-01-15

- Remove `refresh` action.
- Fix project dropdown in time entry form.
- Fix today's duration timer.

## [Refactor] - 2024-01-04

- Refactor extension to use updated Raycast utilities.

## [New Feature] - 2023-02-28

- Add ability to choose a [project task](https://support.toggl.com/en/articles/2220738-tasks) when creating a new time entry.

## [Enhancements] - 2023-07-05

- New preference that allows archived projects to be hidden (default: true).

## [New Feature] - 2023-02-28

- Display the total time tracking in the current today in the main windows navigation title.

## [Update] - 2023-02-13

- Enhanced call to fetch all workspace projects to retrieve 500 instead of default page size introduced in API v9

## [Update] - 2023-02-07

- Upgrade to Toggl API v9

## [Enhancements] - 2023-01-27

- Sort time entries starting from latest

## [New Feature] - 2022-10-20

- Add a manual refresh action to command's main window.

## [New Feature] - 2022-05-23

- Add billing support to the Toggl Track extension. Added the ability to toggle whether a new task is billable or not, as well as indicators to entries. The billable toggle only shows up if the project selected is billable (as determined by the track API)

## [New Feature] - 2022-05-12

- Add ability to filter by client name for projects

## [Initial Release] - 2022-01-27
