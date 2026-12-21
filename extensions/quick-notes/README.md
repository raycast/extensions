# Quick Notes

Create simple markdown notes in Raycast stored locally. No integrations required! Allows you to sync with a folder of your choice.

## Features

- View, create, and delete markdown notes
- Search by note title, body, or tag
- Pin notes to the top of the list, duplicate a note, and read a note on a screen of its own
- Draft and auto-save if you accidentally exit out while creating/editing a new note
- Quick toggle tags for a note, and click a tag in the info panel to filter by it
- View note metadata & tags
- Export notes to a folder to use in another application
- Emoji Support everywhere using `:` 😁
- Setup auto-save to a folder of your choice, set in preferences
- Tag manager
- Ask Raycast AI about your notes, let it create and update them, and `@`-mention a note in AI Chat (Raycast Pro)
- Summarize a note, or get tag and title suggestions, using AI (Raycast Pro)
- Automatic backups that you can restore from `View Notes`
- Quicklinks that open `View Notes` with a note selected
- Widgets for Raycast's root search that show your notes as a list or as cards

If you'd like, you can export or auto-sync your notes as markdown to a directory to use in a 3rd-party app like Obsidian, VS Code, or Notion. This is **completely optional** though and notes will still save locally.

## Raycast AI

With Raycast AI (Raycast Pro), mention the extension and ask in your own words:

- `@quick-notes what did I write about the Lisbon trip?`
- `@quick-notes create a note called Packing list with passport, charger and sunscreen as a checklist`
- `@quick-notes add oat milk to my groceries note`
- `@quick-notes which of my notes are tagged work?`
- `@quick-notes summarize my notes on the Q3 roadmap in three bullet points`
- `@quick-notes tag my note about the 1:1 with Sam as followup`

| Tool           | What it does                                                                          | Asks you first               |
| -------------- | ------------------------------------------------------------------------------------- | ---------------------------- |
| Search Notes   | Finds notes by the words in their title, text and tags, or lists the notes with a tag | No                           |
| Get Note       | Reads one note in full                                                                | No                           |
| List Tags      | Lists your tags and how many notes each is on                                         | No                           |
| Create Note    | Creates a new note; a title that is taken gets a number                               | No                           |
| Append to Note | Adds text to the end of a note                                                        | Yes                          |
| Update Note    | Renames a note, replaces its text, or adds and removes tags                           | Yes, unless only tags change |
| Delete Note    | Deletes one note; its markdown file is moved to the Trash                             | Yes                          |

There is no tool that deletes all notes. What the AI changes is saved the same way as what you change yourself: it is written to your folder and covered by the [backups](#backups).

A single note can be mentioned too: type `@` in AI Chat and pick the note, and it is sent along with your message.

## Markdown Files

Notes written to a folder include YAML frontmatter and an H1 title, so they work out of the box with GitHub Pages / Jekyll blogs and tools like Obsidian:

```markdown
---
title: "Your Blog Post Title"
date: 2026-05-07 10:00:00
icon: "Document"
tags: ["example", "jekyll"]
---

# Your Blog Post Title

Your note body...
```

The frontmatter and generated H1 stay in the file only — they're stripped back out when syncing, so your note body in Raycast stays clean. Tags added to a file's frontmatter are imported (and created) on sync. Frontmatter keys Quick Notes doesn't use (`aliases`, `layout`, ...) are kept as they are.

A file is named after its note's title (`My note` becomes `My-note.md`). A title that can't become a file name that way gets the closest name that works: titles in Chinese, Japanese, Korean or emoji keep their own characters (`日本語.md`), characters Windows doesn't allow are left out, and when two notes would share a name the second gets a number (`My-note-2.md`). Files that exist keep their names.

## Widgets

Two widgets for the top of Raycast's root search. Add them from `Manage Widgets`.

- `Quick Notes` - Your notes as a list
- `Note Cards` - Your notes as cards with their first few lines

Both show pinned notes first, then the most recent, up to 12. Each widget has a `Notes to Show` setting to show only pinned or only recent notes instead.

- Click a note to open it in `View Notes`
- `Copy Note` and `Create Note` are in the Action Panel
- Widgets never change your notes, but note titles are visible whenever Raycast is open. Use `Pinned Notes Only` if you don't want everything on display

## Commands

### View Notes

| Action               | macOS Shortcut | Windows Shortcut |
| -------------------- | -------------- | ---------------- |
| Edit Note            | `⌘`+`E`        | `Ctrl`+`E`       |
| Copy Note            | `⌘`+`⇧`+`C`    | `Ctrl`+`⇧`+`C`   |
| Open Note Externally | `⌘`+`O`        | `Ctrl`+`O`       |
| Show Full Note       | `⌘`+`Y`        | `Ctrl`+`Y`       |
| New Note             | `⌘`+`N`        | `Ctrl`+`N`       |
| Duplicate Note       | `⌘`+`D`        | `Ctrl`+`⇧`+`S`   |
| Pin / Unpin Note     | `⌘`+`.`        | `Ctrl`+`.`       |
| Delete Note          | `⌃`+`X`        | `Ctrl`+`D`       |
| Delete All Notes     | `⌃`+`⇧`+`X`    | `Ctrl`+`Alt`+`D` |
| Summarize with AI    | `⌘`+`⇧`+`A`    | `Ctrl`+`⇧`+`A`   |
| Clear AI Summary     | `⌘`+`⌥`+`A`    | `Ctrl`+`Alt`+`A` |
| Apply / Remove Tag   | `⌘`+`⇧`+`T`    | `Ctrl`+`⇧`+`T`   |
| New Tag              | `⌘`+`⇧`+`N`    | `Ctrl`+`⇧`+`N`   |
| Toggle Info Panel    | `⌘`+`I`        | `Ctrl`+`I`       |
| Sort                 | `⌘`+`S`        | `Ctrl`+`S`       |
| Sync Now             | `⌘`+`R`        | `Ctrl`+`R`       |

More in the Action Panel:

- `Create Quicklink to Note` makes a Raycast Quicklink that opens `View Notes` with that note selected
- `Suggest Tags with AI` and `Suggest Title with AI` (Raycast Pro) only propose: you pick the tags to apply and confirm a new title
- `Restore Backup…` goes back to an earlier state of your notes, see [Backups](#backups)
- Pinned notes are listed in a `Pinned` section above everything else, whatever the sort order

### Create Note Arguments

- `Title` - Title of note
- `Note` - Body of note

### Search Notes Arguments

- `Search` - Text to search in both title and body
- `Tag` - Search by tag

### Export Notes (1-way sync)

- Set a directory to export your notes once
- Setting a folder in extension settings automates this

### Import Notes

- Import multiple `.md` files to your notes

### Sync with Folder (2-way automatic sync)

- Disabled by default
- Set up automatic 2-way sync by adding a folder in settings
  - Adding `.md` markdown files to your folder will sync back to Quick Notes
- Auto-runs every 10min (background sync can be turned off)
- A run in the background shows nothing; how it went is shown next to the command in Raycast
- `Sync Now` in `View Notes` runs the same sync right away, whether or not this command is enabled

## How Syncing Works

A sync only acts on what changed since the last one:

| Since the last sync          | What happens                                                             |
| ---------------------------- | ------------------------------------------------------------------------ |
| Nothing changed              | Nothing                                                                  |
| File edited in another app   | The note is updated from the file                                        |
| Note edited in Raycast       | The file is updated from the note                                        |
| Both edited                  | The file wins, and the Raycast version goes to the Trash as a `.md` file |
| New `.md` file in the folder | It's imported as a note                                                  |
| File deleted from the folder | The note stays and its file is written again                             |
| Note deleted in Raycast      | Its file goes to the Trash                                               |

- Files are never deleted, only moved to the Trash. If there's no Trash (some network drives), the file is left where it is
- Saving a note in Raycast when its file has unsynced edits moves that file to the Trash first
- A file that isn't UTF-8 text is skipped and left as it is
- Renaming or deleting a note doesn't carry over to another computer sharing the folder. That computer will write the old file again

## Backups

Quick Notes keeps copies of your notes and tags in a `backups` folder next to its data:

- one for every day on which something changed, taken before the first change of the day (the last 7 are kept)
- one before `Delete All Notes` and one before a backup is restored (each is kept for at least a week, then the last 5)
- one from before this version first changed notes written by an older version (kept for 60 days)

To go back to one, open the Action Panel in `View Notes` and choose `Restore Backup…`. What you have at that moment is backed up first, so a restore can be undone the same way. `Show Data Folder` in that list opens the folder with the files.

If the notes file can't be read, Quick Notes shows a recovery screen instead of an empty list and saves nothing until you restore a backup or start over. The unreadable file is kept either way.

With an Auto Save Location, a restore never removes a markdown file. The files of the restored notes are brought in line with the backup, and a file whose note isn't in the backup stays in the folder, so the next sync imports it again. After a restore on the recovery screen, a file that differs from the backup is left alone, and the next sync takes what the file says.
