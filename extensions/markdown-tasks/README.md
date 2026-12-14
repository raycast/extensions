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

If your Tasks Folder is an Obsidian vault or a folder inside one, Markdown Tasks looks for [Obsidian Tasks settings](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/main/src/Config/Settings.ts) in the nearest vault's `.obsidian/plugins/obsidian-tasks-plugin/data.json`. It reads `globalFilter` (a string) and `removeGlobalFilter` (a boolean, default `false`). Saved settings still apply if the Tasks plugin is later disabled in Obsidian. No Raycast preference is needed.

With a [Global Filter](https://publish.obsidian.md/tasks/Getting+Started/Global+Filter) such as `#task`, only checkboxes containing that exact, case-sensitive text are listed or changed by **Convert Task Dates**. **Capture Task** and **Ramble Tasks** add the marker to new tasks if it isn't already present.

If **Remove global filter from description** is on in Obsidian Tasks, Markdown Tasks hides standalone markers from task titles without removing them from the Markdown. A nested tag such as `#task/work` still matches and remains visible. Custom checkbox statuses and Global Query are not supported.

Plain folders and vaults with no Tasks settings file or no Global Filter keep their usual behavior. If the settings file is unreadable or its JSON or filter settings are invalid, task lists still show unfiltered checkboxes. **Capture Task**, saving from **Ramble Tasks**, and **Convert Task Dates** (including its preview) report an error instead. Fix the settings or file access, then try again.

## Commands

Capture Task, Ramble Tasks (AI), View Tasks, Search Tasks, Convert Task Dates, Show Today, Show Upcoming, Show Anytime, Show Waiting For, Show Inbox, Tasks in Menu Bar.

## Widgets

Today Tasks, Inbox Tasks, Waiting For, and Task Summary.

## Credits

Based on the task features of the [Obsidian extension](https://www.raycast.com/marcjulian/obsidian) (MIT).
