# Quick Notes Changelog

## [AI Tools, Widgets, Safer Sync and Notes Upgrades] - {PR_MERGE_DATE}

- Raycast AI can work with your notes: `@quick-notes` searches, reads, creates, appends to, updates, tags and deletes notes, and asks before it changes or deletes anything that exists
- Mention a single note in AI Chat with `@`
- Add two widgets for the top of the root search: `Quick Notes` lists your pinned and most recent notes, and `Note Cards` shows them as cards with their first lines
- New actions in `View Notes`: `Pin Note`, `Duplicate Note`, `Show Full Note`, `Create Quicklink to Note`, `Sync Now`, `Restore Backup…`, `Suggest Tags with AI` and `Suggest Title with AI`
- Click a tag in the info panel to filter the list by it
- Notes and tags are backed up before the first change of each day and before `Delete All Notes`, and a backup can be restored from `View Notes`
- A notes file that can't be read shows a recovery screen instead of an empty list, so the next save can no longer overwrite it
- `Sync with Folder` only touches files that changed, no longer overwrites edits made outside Raycast that weren't synced yet, and moves a replaced version to the Trash instead of dropping it
- An edit made in Raycast while the folder was unavailable is no longer undone by the next sync
- Frontmatter keys Quick Notes doesn't use are kept when a file is rewritten
- A file that isn't UTF-8 text is left as it is, instead of being imported with broken characters and written back that way
- Notes whose titles couldn't become file names (Chinese, Japanese, Korean, emoji, characters Windows doesn't allow) and notes that shared a file name now get files of their own
- Background sync no longer shows a toast on every run; its result is shown next to the command
- Search finds notes that have every word of the search in their title, text, tags or AI summary, and no longer matches icon names or dates
- Saving a note that a sync or Raycast AI changed while its form was open asks whether to overwrite or keep both
- Fix notes created or imported at the same moment being edited, tagged or deleted together
- Fix tagging a note with an empty body, and the wrong note being tagged when one note's text contained another's
- Fix AI summaries not being saved for notes created in the same session
- Fix the search text being dropped when notes change or a tag is picked, and notes with tags missing from the tag list not showing when sorting by tags
- Fix what was typed into a note form being lost, instead of kept as a draft, when `Create Note` is closed or Raycast unloads the command while the form is open
- Fix opening and closing a note without changes marking it as updated
- Fix `Summarize with AI` asking the AI about a note that has no text
- Fix the `Delete All Notes` shortcut for Windows in `README.md`
- Update the Raycast API and the other dependencies to their latest versions, and remove `jotai` and `lodash`
- Add tests, run with `npm test`

## [Enhancement] - 2026-08-28

- Fix all keyboard shortcuts to work on Windows and prevent conflicts
- Overhaul tag management: replace the old tag commands with a single `Manage Tags` command for creating, renaming, and deleting tags, with renames applied across all notes
- Add an `Import Notes` command to bring existing `.md` files into your notes folder, with multi-file selection
- Add a `Delete All Notes` action to clear all notes at once
- Give each note an `icon` property, stored in the markdown frontmatter
- Update `README.md`
- Bump all dependencies to the latest

## [Clear Errors for Open Note Externally] - 2026-07-07

- `Open Note Externally` now shows a clear error toast instead of a cryptic macOS "-50" dialog when the auto save folder is unset, missing on disk, or the note's markdown file doesn't exist
- Error toasts for a missing or unset auto save location include a shortcut to open the extension settings

## [YAML Frontmatter] - 2026-07-07

- Notes saved or exported as markdown now include YAML frontmatter (`title`, `date`, `tags`) and an H1 title, ready for GitHub Pages / Jekyll blogs and Obsidian
- `Sync with Folder` understands frontmatter: title, tags, and created date are read from it and it's kept out of your note body in Raycast
- `Sync with Folder` rewrites files in your folder so existing notes pick up frontmatter automatically
- Tags found in synced files' frontmatter are added to your tag list
- Syncing no longer removes notes that haven't been saved to the folder yet
- Fix sync errors being silently swallowed instead of showing a toast
- Fix renaming a note logging an error when the old file was never saved to the folder
- Fix `Open Note Externally` opening a bogus path when no auto save location is set

## [Windows Compatibility] - 2025-12-10

- Normalize path handling with `path.join` so Quick Notes works on macOS and Windows Raycast.

## [Bugfix] - 2025-08-04

- Fix note opening externally if note title contains space

## [New Command] - 2025-06-26

- Open Note Externally

## [New Commands] - 2025-04-08

- 3 new commands to use outside of `View Notes`: `Create Note`, `Create Tag`, `Search Notes`
- Can now use these commands to intake note from clipboard, selected text, etc. using Raycast Quicklinks

## [AI Summary] - 2024-08-03

- Raycast Pro users can now summarize notes using AI
- Summarize a note using `⌘ + I`
- Clear note summary using `⌘ + ⇧ + I`

## [Performance] - 2024-07-18

- Reduce lag when loading and searching

## [Bugfix] - 2024-06-07

- Fix to respect sort when filtering by tag
- Fix bug where search wasn't working at all

## [Better Tag Management] - 2024-05-29

- New quick add / remove tags using `⌘ + T`
- Quick tag sort from dropdown in search
- Updated new tag shortcut to `⌘ + ⇧ + T`
- Updated filter tag to `⌘ + F`
- Better word count in metadata to account for MD

## [Bugfix] - 2024-05-24

- Remove create button on the sort action, unintended

## [Metadata Menu and Sort] - 2024-05-23

- New note metadata menu to show tags and other details for a note using `⌘ + M`
- Sort straight from the notes list instead of preferences using `⌘ + S`
- Both these new features save your settings in Cache
- Removes sort from preferences

## [Copy Action] - 2024-05-08

- New `Copy to Clipboard` action on note body using `⌘ + ⇧ + C`
- Update README and metadata images accordingly

## [2-Way Folder Sync] - 2024-04-25

- New `Sync with Folder` command (disabled by default) to allow for syncing existing `.md` files into quick notes
- Remove tag and title from body in synced folder as it's not that useful
- Use Mac trash instead of permanent delete of files in synced folder

## [New Sort Feature] - 2024-04-11

- Categorize notes by tags on the main page by updating `Sort Notes By` in extension settings
- Fixed a bug where tags were not deleted on the note itself when deleting a tag
- Switch filter and view tag commands
- Update README

## [Initial Version] - 2024-02-29
