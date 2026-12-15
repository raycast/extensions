# Quick Notes Changelog

## [Bugfix] - {PR_MERGE_DATE}

- Fix the backup taken before a restore or `Delete All Notes` being removed after several restores in a row. It's now kept for at least a week
- Update `README.md`

## [AI Tools, Widgets, Safer Sync and Notes Upgrades] - 2026-12-11

- Add Raycast AI tools: ask `@quick-notes` to search, read, create, update, tag, or delete notes (it asks before changing or deleting one), and `@`-mention a single note in AI Chat
- Add `Quick Notes` and `Note Cards` widgets that show your pinned and recent notes in the root search
- Add `Pin Note`, `Duplicate Note`, `Show Full Note`, `Create Quicklink to Note`, `Sync Now`, `Suggest Tags with AI`, and `Suggest Title with AI` actions to `View Notes`
- Add automatic backups with a `Restore Backup…` action, and a recovery screen if the notes file can't be read
- Overhaul `Sync with Folder`: it only touches files that changed, no longer overwrites edits made outside Raycast, moves anything it replaces to the Trash, and stays quiet when it runs in the background
- Keep frontmatter keys Quick Notes doesn't use, skip files that aren't UTF-8, and give notes with Chinese, Japanese, Korean, or emoji titles their own files
- Improve search to match every word across title, body, tags, and AI summary, and click a tag in the info panel to filter by it
- Ask whether to overwrite or keep both when a note changed while you were editing it
- Fix notes created at the same moment being edited, tagged, or deleted together, plus lost drafts, tags applied to the wrong note, AI summaries not saving, and the search text being cleared
- Bump all dependencies to the latest and remove `jotai` and `lodash`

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
