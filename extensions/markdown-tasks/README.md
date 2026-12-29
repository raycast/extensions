# Markdown Tasks

Things-style task management for plain Markdown files in a folder you choose: any local folder, including iCloud Drive and Dropbox.

## Setup

1. Open any command. Raycast asks for a **Tasks Folder**. Subfolders are included.
2. Optional: set **Open Tasks In** to Obsidian, VS Code, Cursor or Zed. The default opens notes in your default Markdown app.

## Task format

Tasks are Markdown checkboxes with date markers, which are plain text and readable in any editor:

```markdown
- [ ] Draft the proposal ⏳ 2026-12-12 📅 2026-12-15
- [ ] Hear back from Sam #waiting ⏳ 2026-12-11
- [x] Book flights ✅ 2026-12-09
```

- **When:** `⏳` (scheduled) or `🛫` (start)
- **Deadline:** `📅`
- **Inline fields:** set **Date Format** to Inline Fields to write `[scheduled:: 2026-12-12] [due:: 2026-12-15]` instead. Both formats are always read, and a task keeps the format it already uses. To rewrite existing tasks in either format, run **Convert Task Dates** (undoable).
- **Waiting For:** a `#waiting` tag; the When date is the follow-up day
- **Priority:** `🔺 ⏫ 🔼 🔽 ⏬` (highest to lowest, as in Obsidian Tasks), `[priority:: high]`, or todo.txt's `(A)` to `(E)` at the start of the task. All three are always read; **Priority Format** picks the one written for new priorities, and a task keeps the format it already uses. Set it from the Capture and Edit forms or with **Set Priority** (⌘⇧P). Tasks on the same day sort by priority.
- **Task Tag (optional):** set one, like `#task`, and only checkboxes with it count as tasks. New tasks get it, and it can be hidden in titles.
- **Copy Task** (⌘⇧C) copies the title, full notes and subtasks, project and deadline as Markdown, e.g. to paste into an AI chat.
- **Projects:** notes whose frontmatter has `type: project` (both configurable). Create one from Capture Task's project menu with **New Project…** (saved in `Projects/` by default). Tasks with no project go to the inbox note (`Inbox.md` by default).

The folder can start empty: the inbox note and project notes are created as you add tasks.

## Commands

Capture Task, View Tasks, Search Tasks, Convert Task Dates, Show Today, Show Upcoming, Show Anytime, Show Waiting For, Show Inbox, Tasks in Menu Bar.

## AI Chat

Mention `@markdown-tasks` in Raycast AI Chat or Quick AI to read and change tasks in plain language:

- "What's on my plate today?" / "What's due this week in SES?" / "What did I finish yesterday?"
- "Fix the PDU template in configurator tomorrow, and email Dan the report by Friday"
- "Mark the NetSuite report done" / "Move the Dan email to Inbox" / "Push the PDU task to Monday"

Combine it with another extension to turn its content into tasks, e.g. `@granola @markdown-tasks create tasks from my last meeting`. Raycast asks you to confirm every add, edit and delete.

## Widgets

Today Tasks, Inbox Tasks, Waiting For, and Task Summary.

## Credits

Based on the task features of the [Obsidian extension](https://www.raycast.com/marcjulian/obsidian) (MIT).
