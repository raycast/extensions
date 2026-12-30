# OpenTodo Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Initial release of this unofficial Raycast client for self-hosted OpenTodo on macOS and Windows. Menu bar features require macOS.
- Requires the [OpenTodo task query API](https://github.com/OpenTodoApp/OpenTodo/pull/2962). Saved lists, live filters, task placement and availability come from the server. Older servers show an update prompt.
- Remote servers require HTTPS. Encrypted fields are read-only, and task and note tools check encryption before sending text.
- Quick Add and the task form preserve start times. Archived sections stay out of project lists.
- Added workspace-isolated OpenTodo integration supporting `ot_…` and workspace-scoped `otw_…` API tokens, all 8 per-workspace feature flags, and instant workspace switching (`⌘⇧W`).
- Added 15 commands: **My Tasks**, **Quick Add Task** (native 10-language NLP), **Create Task**, **Projects & Reusable Lists**, **Notes & Daily Note**, **Quick Capture Note**, **Habits**, **Time Tracking & Focus**, **Stop / Start Timer**, **Objectives, Review & Away**, **Routines & Automations**, **Search Everywhere** (including live OpenTodo filter queries), **Menu Bar Tasks & Timer**, **Customize Menu Bar Sections**, and **Switch Workspace**.
- Added configurable Open Tasks, Focus and Habits widgets for Root Search. Start a suggested task in one click, pause, resume, extend or finish, and sync work periods to OpenTodo.
- Added 12 workspace-aware Raycast AI tools (`@opentodo`) for tasks, projects, notes, habits, timers, objectives, and workspaces.
- Added synchronous cache hydration, lightweight background metadata refresh, and optimistic mutations for a non-blocking UX.
