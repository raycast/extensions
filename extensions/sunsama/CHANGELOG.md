# Sunsama Changelog

## [Widgets, Weekly View, and Parallel Tasks] - {PR_MERGE_DATE}

- Add two widgets for Root Search: **Tasks** lists what's left this week or just
  today, and **Weekly Objectives** lists the week's objectives. Open, complete,
  and time tasks straight from the card.
- Add **View This Week**, with the week's objectives and tasks day by day. Add
  and complete objectives there, and link tasks to them.
- Set a task to Focused or Parallel when you add or edit it, or from its
  actions. Parallel tasks can have timers running together, and each one shows.
- Set a task's priority, due date, and objective, add time you already worked,
  and mark a completed task as incomplete (⌘↩ on macOS, Ctrl+↩ on Windows).
- Set "Week Starts On" in the extension preferences if your Sunsama week doesn't
  start on Monday. Snoozing a task to Next Week follows it too.
- Delete a subtask, or convert it to a task of its own.
- Ask `@sunsama` in Raycast AI to list, add, or complete weekly objectives, log
  time, or set a task's priority, due date, objective, or Parallel mode.
- Asking Raycast AI to stop the timer without naming a task now stops every
  running timer.
- Show an error with a Retry action when tasks can't load, instead of a list
  that never finishes loading.
- Update the icon to Sunsama's new logo.
- Clearing a task's time estimate in Edit Task now removes it.
- Signing out no longer opens the sign-in page again, and now also clears saved
  tasks and your default channel. Everything saved now belongs to one sign-in,
  so pick your default channel again after updating.
- Fix being signed out when several requests renewed the sign-in at once, and
  sign-ins failing when they took more than a minute.
- Fix a running timer counting its current session twice.
- Fix Move up and Move Down moving hidden tasks out of place.
- Fix durations like `-30m`, `.5h`, or `1.5` being read as a different time.
  They now show an error; type `1.5h` for an hour and a half.
- Keep the saved channel list when refreshing it fails partway, and say so.
- Only open a task's linked item when its link is a web address.
- Sign out from an empty list too, and hide Move up and Move Down while
  searching, where they could move a task past one you can't see.
- Fix submitting Add Task or Add Subtasks twice in a row creating duplicates.

## [Fix Sign-In Crash] - 2026-10-29

- Fixed every command failing with "crypto is not defined" on some Macs when
  signing in to Sunsama.

## [Fix Store Publish] - 2026-09-25

- Fixed the store build failing on the AI tools' subtask lists. The AI now
  sends subtasks one per line instead of as a list. Nothing changes for you.

## [Deep Links] - 2026-09-25

- Turn on "Use Deep Links" in the extension preferences to open tasks in the
  Sunsama desktop app instead of the website. No workspace URL needed.

## [Task Details Pane] - 2026-09-21

- Turn on "Show task details" in View Today's Tasks preferences to open a side
  pane with the selected task's notes, subtasks, channel, category, planned and
  tracked time, calendar slots, the linked item, and created/modified dates.
- Yesterday's calendar events no longer show up in today's list when Sunsama
  rolls them forward.

## [AI Extension] - 2026-09-11

- Ask Raycast AI to manage your day: mention `@sunsama` in AI Chat to list a
  day's tasks and channels, add tasks (with notes, a channel, planned time,
  subtasks, or a pasted link), edit, complete, reschedule, and delete tasks,
  add subtasks, and start or stop timers. Editing, completing, rescheduling,
  or deleting a task asks you to confirm first.

## [Default Channel for Linked Tasks] - 2026-09-09

- A pasted link now keeps whichever channel Sunsama's own automation assigns to
  it, and falls back to your default channel when no automation fires. Picking a
  channel yourself still wins.
- Add Task opens its connection to Sunsama while you type, so submitting no
  longer waits for it.

## [Initial Version] - 2026-09-05

Manage your Sunsama tasks from Raycast, over Sunsama's official MCP server.

- **Add Task** — create a task on any day, with notes, a channel, a time
  estimate, and subtasks. Paste a link from any service Sunsama connects to
  (Trello, GitHub, Todoist, ClickUp, Jira, Linear, Asana, Notion, Gmail, Slack
  and more) and it's attached as a natively linked task, titled from the item
  itself. No API keys to supply.
- **View Today's Tasks** — today's tasks in Sunsama's own order. Start and stop
  timers on tasks and subtasks, complete, edit, snooze to another day, set
  planned time, reorder, open the linked item, manage subtasks, and delete.
  Actions apply immediately and roll back if the request fails.
- **Set Default Channel** — pick the channel new tasks default to.
- Sign in once through the browser with OAuth; access refreshes itself. A Sign
  Out action clears it.
