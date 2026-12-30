# OmniFocus Changelog

## [Capture Tasks with AI] - {PR_MERGE_DATE}

### Added

- Capture tasks from selected or copied text with Raycast AI or an OpenAI-compatible endpoint. Review dates, reminders, project and tag suggestions, and possible duplicates before saving.

## [Today widget] - 2026-12-11

### Added

- Today widget: your tasks for today in Raycast's Root Search, matching OmniFocus's Forecast (tasks due, planned or tagged for today, and overdue tasks), plus your flagged tasks. Click a task to open it in OmniFocus, or complete it from its actions. Its settings can show only today's, flagged or inbox tasks, leave out long-overdue tasks, and include tasks due soon. It never opens OmniFocus or changes its window on its own

## [Raycast API 2] - 2026-12-06

### Changed

- The "Clean Up" and "Group By" actions are now "Clean up" and "Group by", following Raycast's title case rules

## [Polish and cleanup] - 2026-12-04

### Added

- Search Tasks: All Tasks, the new first option in the dropdown, lists every remaining task in the inbox and all projects, so you can find a task without knowing its perspective. It's the default unless you've set a Default Perspective, and it doesn't change the OmniFocus window
- Search Tasks opens with the last loaded list while it refreshes, so it no longer waits for OmniFocus

### Changed

- Add Task puts a task with a project straight into that project. It used to stay in the inbox, with the project assigned, until the next Clean Up
- Delete now asks for confirmation before deleting a task
- Adding, completing and deleting tasks and cleaning up now show a progress toast ("Adding task…") until OmniFocus is done, and errors include the reason
- Completing or deleting a task from its details view returns to the list instead of showing the old task
- The "Submit" button in Add Task is now called "Add Task"
- Defer, planned and due dates from Add Task now use the default times set in OmniFocus (Settings > Dates & Times) instead of midnight, so a task due today is no longer overdue as soon as it's added
- Due dates use an alarm icon instead of a calculator
- "OmniFocus" is spelled correctly in messages and actions
- OmniFocus is detected by its app ID, so it's found whatever the app is called
- README rewritten: it was duplicated and described the removed inbox command
- Search Tasks: the dropdown now only picks the perspective, so it always shows which one you're in. Grouping moved to a Group By submenu in the actions (⌘G)
- Search Tasks: Open in OmniFocus (⌘O) is now available directly in the list
- Search Tasks: the details panel now shows each task's project (or Inbox), and Group By Project calls the section for tasks without a project "Inbox" instead of "No Project"
- Projects show their folder, such as "Work › Single Action", in Add Task and in Search Tasks (details and Group By Project), so projects with the same name can be told apart
- Commands renamed to follow Raycast's naming guidelines: "Add a Task" is now "Add Task", and "List the Tasks of Your Perspectives" is now "Search Tasks". Hotkeys, aliases and preferences are kept

### Removed

- Leftover code from the List Inbox command removed in 1.1.0

## [Faster task lists] - 2026-12-03

### Fixed

- List Tasks no longer fails with "Cannot get your perspectives or the associated tasks" on perspectives with a few hundred tasks or more. Task details are now read inside OmniFocus in one step, so even perspectives with over a thousand tasks load in a couple of seconds
- List Tasks no longer briefly shows "No tasks in …" while a perspective is still loading

## [Fix special characters, nested tags and error handling] - 2026-12-03

### Fixed

- Task names, notes, tags, project names and perspective names containing backticks, `${...}` or backslashes no longer break commands
- Choosing a nested tag in Add a Task now assigns that tag instead of creating a duplicate at the top level (#21696)
- Add a Task no longer creates a duplicate task when a tag or project can't be assigned; the form closes and says what's missing
- Tags typed in "Tags to create" are no longer added twice on retry, and empty entries (such as a trailing comma) are ignored
- Projects with the same name in different folders are now assigned correctly
- Add a Task no longer shows a blank screen when tags or projects fail to load
- Add a Task and List Tasks now explain when OmniFocus isn't installed or Pro isn't active, instead of showing a generic error
- The "Automation in OmniFocus Pro" button now opens the OmniFocus page
- Quick Add to Inbox now reports errors (including OmniFocus not being installed) in a toast that keeps Raycast open, and confirms success with a HUD

## [Planned Date support] - 2026-09-14

### Added

- Planned Date field in the Add a Task form (requires OmniFocus 4.7 or later)
- Planned dates shown in task lists and task details

## [1.2.1] - 2025-05-13

### Fixed

- Action name with double or single quotes no longer breaks the action creation
- Defer dates and due dates are now properly assigned

## [1.2.0] - 2025-03-14

### Added

- General quality of life improvements, specifically:
  - Two new Preferences options for controlling List Task behavior
  - Ability to group tasks by various categories
  - Ability to perform a Clean Up of completed tasks

## [1.1.0] - 2025-02-26

### Removed

- The list inbox command has been removed in favor of the list tasks command

### Added

- List tasks command that will allow you to list tasks from your perspectives (built-in and custom)
  - Please note that this will open OmniFocus in the background and change the view. That is a limitation of OmniFocus AppleScript

## [1.0.1] - 2025-01-22

### Fixed

- Fail gracefully when no subscription is active

### Documentation

- Update README about requirements

## [Initial Version] - 2025-01-02

### Added

- Quick Add To Inbox command to rapidly add tasks to OmniFocus inbox
- Add A Task command with support for:
  - Project assignment
  - Due dates
  - Defer dates
  - Tags
  - Flagged status
  - Notes
- List The Tasks In Your Inbox command with ability to:
  - View all non-completed, non-dropped inbox tasks
  - Complete tasks
  - Delete tasks
  - Open tasks in OmniFocus
  - View task metadata (tags, due dates, defer dates, flagged status)
