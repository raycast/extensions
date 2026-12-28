# Markdown Tasks Changelog

## [Copy Task] - {PR_MERGE_DATE}

- **Copy Task** (⌘⇧C) copies the title, full notes and subtasks, project and deadline, ready to paste into an AI chat. Also in the menu bar, and the widgets' Copy Task now includes the same details

## [Priority] - 2026-12-21

- Set a priority on any task (highest, high, medium, low, lowest) from Capture Task, Edit Task, or the new Set Priority action (⌘⇧P). Rows show it as an icon, and the detail panel lists it
- Reads Obsidian Tasks emoji (`🔺 ⏫ 🔼 🔽 ⏬`), inline fields (`[priority:: high]`) and todo.txt (`(A)` to `(E)`). The new Priority Format preference picks the one written; a task keeps the format it already uses
- Today, Anytime, Inbox, All and the menu bar list higher priority tasks first within each group. Upcoming and Waiting For stay in date order, with priority breaking ties
- `@markdown-tasks` in AI Chat can set, change, clear and filter by priority

## [Raycast AI Support] - 2026-12-17

- New: mention `@markdown-tasks` in Raycast AI Chat or Quick AI to manage tasks in plain language. Ask what's due today or this week, add tasks (one or many, with projects, When and due dates, notes and #waiting), edit, complete, cancel, move or delete them, and create projects. Raycast asks you to confirm every change
- Combine it with other AI extensions, e.g. `@granola @markdown-tasks create tasks from my last meeting`
- Deprecated: the Ramble Tasks command has been removed, along with its Review Before Saving and AI Model preferences. Type or dictate the same text to `@markdown-tasks` in AI Chat instead: it picks projects and dates, and you can correct it in the chat. Remove any hotkey or alias you set for Ramble Tasks

## [Task Tag] - 2026-12-15

- Optional Task Tag: only checkboxes with the tag count as tasks, and it can be hidden in titles
- Date format option renamed to Inline Fields
- Hidden folders are skipped instead of a fixed list

## [Initial Version] - 2026-12-14

- Task lists, capture, Ramble, search, menu bar and widgets over Markdown files in any folder
- Dates in Obsidian Tasks emoji or Dataview format
- Open tasks in the default app, Obsidian (optionally at the line via Advanced URI), VS Code, Cursor or Zed
