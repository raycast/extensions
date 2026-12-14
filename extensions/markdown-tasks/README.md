# Markdown Tasks

Things-style task management for plain Markdown files in a folder you choose: iCloud Drive, Dropbox, any local folder, or an Obsidian vault.

## Setup

1. Open any command. Raycast asks for a **Tasks Folder**. Subfolders are included.
2. Optional: set **Open Tasks In** to Obsidian, VS Code, Cursor or Zed. The default opens notes in your default Markdown app.

## Task format

Tasks are Markdown checkboxes with [Obsidian Tasks](https://publish.obsidian.md/tasks/) date markers, which are plain text and readable in any editor:

```markdown
- [ ] Draft the proposal ⏳ 2026-12-12 📅 2026-12-15
- [ ] Hear back from Sam #waiting ⏳ 2026-12-11
- [x] Book flights ✅ 2026-12-09
```

- **When:** `⏳` (scheduled) or `🛫` (start)
- **Deadline:** `📅`
- **Dataview format:** set **Date Format** to Dataview to write `[scheduled:: 2026-12-12] [due:: 2026-12-15]` instead. Both formats are always read, and a task keeps the format it already uses. To rewrite existing tasks in either format, run **Convert Task Dates** (undoable).
- **Waiting For:** a `#waiting` tag; the When date is the follow-up day
- **Projects:** notes whose frontmatter has `type: project` (both configurable). Create one from Capture Task's project menu with **New Project…** (saved in `Projects/` by default). Tasks with no project go to the inbox note (`Inbox.md` by default).

The folder can start empty: the inbox note and project notes are created as you add tasks.

### Obsidian Tasks Global Filter

Markdown Tasks uses the nearest vault's saved [Global Filter](https://publish.obsidian.md/tasks/Getting+Started/Global+Filter), even when your Tasks Folder is a subfolder or symlink. Lists and date conversion match the exact, case-sensitive text. Capture Task and Ramble Tasks add it when missing. If Obsidian Tasks is set to hide the filter, Raycast hides standalone markers from titles while keeping nested tags visible and leaving the Markdown intact.

Plain folders and vaults without a filter work as usual. If the saved settings are invalid or unreadable, lists fall back to unfiltered tasks, but capture, Ramble saves, and date conversion (including preview) report an error. Fix the settings or file access and try again.

## Commands

Capture Task, Ramble Tasks (AI), View Tasks, Search Tasks, Convert Task Dates, Show Today, Show Upcoming, Show Anytime, Show Waiting For, Show Inbox, Tasks in Menu Bar.

## Widgets

Today Tasks, Inbox Tasks, Waiting For, and Task Summary.

## Credits

Based on the task features of the [Obsidian extension](https://www.raycast.com/marcjulian/obsidian) (MIT).
