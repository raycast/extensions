# Obsidian Organizer

Find tasks across your Obsidian vault and edit them in the notes where you wrote them. A checkbox in a daily note, a meeting summary, or a project plan appears in the same searchable list. Obsidian can be closed.

## Get started

Run **Browse Obsidian Tasks** and choose the root folder of a local vault. That's the only required preference. Back up your vault before editing. The command reads saved Markdown files in the folder and its subfolders, watches for changes while open, and starts with open tasks across all dates.

For example, imagine these lines in two different notes:

```markdown
- [ ] Review [[Launch plan|the plan]] #launch ⏫ 📅 2027-04-16
- [ ] Send the agenda to the team #launch ⏳ 2027-04-14
```

Search for `#launch` to see both. Select the first task and press **Return** to change its deadline. The editor shows the original Markdown, including the link and tag. Press **⌘Return** to save or **Esc** to discard the draft. The edit goes back to the selected occurrence in its source note.

## Working with Obsidian Tasks

Organizer reads the [Tasks plugin](https://publish.obsidian.md/tasks/Introduction) emoji format and the vault's saved status types, including custom symbols. It honors the plugin's automatic done and canceled date settings when completing or canceling supported tasks. It reads settings from `.obsidian/plugins/obsidian-tasks-plugin/data.json`. Without this file, standard checkboxes and default date settings still work.

Organizer scans saved checkboxes independently. It does not run Tasks queries, apply the plugin's Global Filter or Global Query, or follow custom status cycles. Results can therefore differ from a query in Obsidian. Hidden paths, symbolic links, frontmatter, comments, fenced code, unknown status symbols and `NON_TASK` items are skipped.

Custom symbols such as `[>]` can appear in the list with their configured status. Use **Open in Obsidian** to edit those tasks, recurrences, completion actions or ambiguous metadata. Organizer does not create the next instance of a recurring task.

Keep dates and priorities at the end of a task, after the description and tags. If text follows a field, as in `Buy milk ⏫ for the team`, Organizer shows the full text and offers **Open in Obsidian** to edit it.

## Browse and edit

| Action                                                  | Default shortcut |
| ------------------------------------------------------- | ---------------- |
| Edit Markdown, priority, start, scheduled and due dates | Return           |
| Complete or reopen with an empty search                 | Space            |
| Complete or reopen while searching; save a form         | ⌘Return          |
| Previous or next page (25 matches per page)             | ← / →            |
| Previous or next page while searching                   | ⇧← / ⇧→          |
| Filter by status or date range                          | ⌘⇧F              |
| Show or hide task details                               | ⌘⇧D              |
| Open the source note without saving a draft             | ⇧Return          |
| Refresh saved notes                                     | ⌘R               |

Press **⌘K** for actions including **Cancel Task** and **Reset Filters**. Pasting a single space into an empty search can also toggle the selected task. Choose a layout without Space under **Task Shortcuts** to disable that behavior.

Overdue tasks appear first. For open tasks the date filter uses the due date, then scheduled date, then start date. Closed and canceled tasks use their respective status dates. A date inferred from the filename is labeled **Note date** and never makes a task overdue. Weeks start on Monday.

## Files and privacy

Organizer checks the file version, task line and Tasks settings before saving. It stages the replacement beside the note, replaces the file and verifies the saved text. If a conflict occurs, refresh and review the source before editing again. Other apps can still write during the final replacement. Avoid simultaneous edits and check the note after any interrupted save.

The extension keeps the task list in memory and makes no network requests. Raycast manages the vault preference. Organizer saves filters, the page number and an optional selection fingerprint in Raycast's local storage under a hashed folder key. It restores the selection when possible. **Reset Filters** clears the saved view. Organizer does not save searches, drafts or task text in that storage. Raycast's own history, diagnostics and sync settings are separate; review them before using sensitive notes.
