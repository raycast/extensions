# OpenTodo Changelog

## [1.1.0 – People, Pinned Notes and Work Blocks] - {PR_MERGE_DATE}

- Search **People** by name, nickname or circle. See local time, recent interactions and linked tasks in one conversation brief. Log a call or link an existing task without inviting anyone.
- Find overdue catch-ups and upcoming birthdays in **Keep in Touch**. Log contact or snooze reminders using OpenTodo's quiet periods.
- Pin notes above recent notes and use `pin:` or `pin:Title` in **Quick Capture Note** to append to a pin.
- Schedule 30, 60 or 90 minutes at a time, split tasks across days and start Focus from today's blocks. Planning leaves deadlines and tracked time unchanged.
- Finish a paused Focus session even if its task was deleted. Stop actions in Raycast respect the countdown, including pauses and extensions. Finish a countdown before switching timers.
- Existing commands still support OpenTodo v1.29. Work blocks require v1.31, pins v1.32 and People v1.34. Raycast checks the server's available features.

## [Initial Version] - 2027-01-01

- Initial release of this unofficial Raycast client for self-hosted OpenTodo on macOS and Windows. Menu bar features require macOS.
- Requires the [OpenTodo task query API](https://github.com/OpenTodoApp/OpenTodo/pull/2962). Saved lists, live filters, task placement and availability come from the server. Older servers show an update prompt.
- Remote servers require HTTPS. Encrypted fields are read-only. Commands and AI tools check encryption before sending text.
- Task edits send only changed fields. Move actions wait until OpenTodo confirms the task’s workspace.
- Quick Add and the task form preserve start times. With clipboard or selection prefill enabled, Create Task leaves the title blank after you save. Archived sections stay out of project lists.
- Daily notes use the project and template you chose in OpenTodo. Raycast checks the note’s workspace before appending text.
- Added workspace-isolated OpenTodo integration supporting `ot_…` and workspace-scoped `otw_…` API tokens, all 8 per-workspace feature flags, and instant workspace switching (`⌘⇧W`).
- Added 15 commands: **My Tasks**, **Quick Add Task** (native 10-language NLP), **Create Task**, **Projects & Reusable Lists**, **Notes & Daily Note**, **Quick Capture Note**, **Habits**, **Time Tracking & Focus**, **Stop / Start Timer**, **Objectives, Review & Away**, **Routines & Automations**, **Search Everywhere** (including live OpenTodo filter queries), **Menu Bar Tasks & Timer**, **Customize Menu Bar Sections**, and **Switch Workspace**.
- Added configurable Open Tasks, Focus and Habits widgets for Root Search. Next 7 Days includes tasks by start date. You can pause, resume, extend or finish a Focus session. Changing filters preserves paused sessions.
- Time Tracking counts all entries for the selected workspace, even beyond the first 200. Raycast asks before replacing a running timer. If you switch tasks on another device, a stale Stop action leaves the new timer running.
- Added 12 workspace-aware Raycast AI tools (`@opentodo`) for tasks, projects, notes, habits, timers, objectives, and workspaces.
- Added synchronous cache hydration, lightweight background metadata refresh, and optimistic mutations for a non-blocking UX.
