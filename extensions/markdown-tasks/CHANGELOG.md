# Markdown Tasks Changelog

## [Edit with AI] - {PR_MERGE_DATE}

- **Edit with AI** (⌘⇧E): type a change like "move to Friday, high priority" and it's applied to the selected task. It can change the title, notes, dates, priority, status, project or area, and you can undo it

## [Areas and Doing] - 2026-12-30

- Group projects into areas, like Things: add `area: Work` to a project's frontmatter. Lists grouped by project now show each area's tasks with no project, then its projects
- Filter Today and every other list, and the menu bar, by area
- Add or move a task straight into an area without picking a project. It's saved in the area's own note (`type: area`), created in `Areas/` when first needed
- Capture Task's Project field is now List, since it holds areas too. It can create areas, and asks for an area when creating a project
- `@markdown-tasks` in AI Chat can filter by area, add or move tasks to one, and create projects in one
- Anytime no longer lists undated Inbox tasks, matching Things. They stay in Inbox until you move or schedule them
- Copy Task includes the area
- New preferences: Area Property and Areas Folder
- Mark the task you're working on now with **Start Doing** (⌘⇧N). It's saved as a `#doing` tag, and only one task is doing at a time: starting another clears the old one
- The doing task sits in a Doing section at the top of every list, whatever its dates or project, and has its own icon in rows, widgets and the detail panel
- The menu bar shows the doing task as its title (unless the title is set to None), with its own section and actions
- **Start Doing with Focus** starts a Raycast Focus session for the task (25, 50 or 90 minutes, or no limit). New preferences: Focus Lengths sets the lengths offered, and Focus Categories picks what it blocks. Completing or canceling the task ends that session
- `@markdown-tasks` in AI Chat can tell you what you're doing and start or stop doing a task

## [Copy Task] - 2026-12-29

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
