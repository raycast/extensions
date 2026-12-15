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
- **Task Tag (optional):** set one, like `#task`, and only checkboxes with it count as tasks. New tasks get it, and it can be hidden in titles.
- **Projects:** notes whose frontmatter has `type: project` (both configurable). Create one from Capture Task's project menu with **New Project…** (saved in `Projects/` by default). Tasks with no project go to the inbox note (`Inbox.md` by default).

The folder can start empty: the inbox note and project notes are created as you add tasks.

## Commands

Capture Task, Ramble Tasks (AI), View Tasks, Search Tasks, Convert Task Dates, Show Today, Show Upcoming, Show Anytime, Show Waiting For, Show Inbox, Tasks in Menu Bar.

## Widgets

Today Tasks, Inbox Tasks, Waiting For, and Task Summary.

## Credits

Based on the task features of the [Obsidian extension](https://www.raycast.com/marcjulian/obsidian) (MIT).
