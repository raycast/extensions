# Obsidian Changelog

## [Fix Custom Action Quicklinks] - 2026-12-22

- Show how to create a new Quicklink when the linked action cannot be found.

## [Load Bookmarked Notes from bookmarks.json] - 2026-12-15

- Read the vault's bookmarks.json in Bookmarked Notes and the menu bar instead of scanning every note in the vault
- Show bookmarked notes in the order of Obsidian's Bookmarks pane, and show bookmark changes made in Obsidian right away

## [Bookmarked & Recent Notes Widget] - {PR_MERGE_DATE}

- Added a **Bookmarked & Recent Notes** widget for Root Search that lists your bookmarked notes in the order of Obsidian's Bookmarks pane, followed by your most recently modified notes
- Clicking a note opens it in Obsidian, and each note has a **Copy Note Path** action
- Updated `@raycast/api` to 2.17.1

## [Expand ~ in vault paths] - 2026-12-03

- Accept vault paths that start with `~` in the Path to Vault preference, e.g. `~/obsidian/Personal`, instead of silently ignoring them

## [Obsidian AI Skills] - 2026-11-16

- Use Obsidian Markdown, Obsidian Bases, and JSON Canvas skills in Raycast AI to write notes and draft Bases and Canvas files.

## [Fix Create Note saving] - 2026-11-11

- Keep the Create Note form open when saving fails or an overwrite is canceled, and report the failure to the AI tool
- Reject note names that are blank, start with a dot, or contain `/` or `\`, and paths outside the vault
- Save `Task.md` as `Task.md` instead of `Task.md.md`

## [Fix Search Note crash when vault path is not in note path] - 2026-11-05

- Fix a crash in Search Note when a note's path does not contain the vault path (e.g. on Windows with different separators), caused by `split(vault.path)[1]` returning undefined
- Fix `trimPathToMaxLength` stripping the first character of paths without a leading separator

## [Quick Capture Validation] - 2026-10-10

- Restrict Quick Capture to existing regular Markdown files inside the vault
- Keep multiline captures in one list item and document route setup and append behavior

## [Quick Capture] - 2026-10-02

- Add a Quick Capture command for preset Daily Note, To Do, and Shopping routes without the Advanced URI plugin

## [Fix notes not loading when a file name contains a backslash] - 2026-09-28

- Fix Search Note and Bookmarked Notes showing no notes for a vault when any note's file name contains a backslash

## [Fix Search Media crash when opened via hotkey] - 2026-09-24

- Fix a crash in Search Media when the command is launched without a search argument, e.g. via a hotkey

## [Added contributor] - 2026-09-07

## [Fix Misleading Required Plugin Message] - 2026-09-06

- Name the core plugin a command actually needs instead of always naming Daily Notes, so Open Workspace now asks for Workspaces
- Drop the core plugin sentence from the Append Task message, which only needs Advanced URI
- Retitle the screen to "Required plugins missing", since Advanced URI is often already installed

## [Fix Open Note on Creation] - 2026-08-27

- Open the created note in Obsidian before the command window closes, so the "Open on creation" preference works reliably

## [Exact Content Match Navigation] - 2026-08-27

- Show each exact content occurrence as a separate result with highlighted context and line and column information
- Open Obsidian at the selected occurrence using the official Obsidian CLI
- Exclude fuzzy-only candidates without a literal title, path, or content match

## [Fix Plugin Configuration Permission Errors] - 2026-08-19

- Prevent plugin checks from crashing when Obsidian configuration files cannot be read

## [Fix AI searchNote OOM on oversized Markdown] - 2026-08-15

- Skip Markdown files larger than 1 MiB during full-content search instead of reading them into the 100 MB extension heap
- Limit tag search on oversized files to a growing prefix (64 KiB steps, 1 MiB cap) so YAML tags still match when frontmatter crosses the first chunk
- Default the AI `searchNote` `searchContent` parameter to `false`, matching the UI Search Note command

## [Fix Delete Note Shortcut] - 2026-07-18

- Update the Delete Note action to use the common `Keyboard.Shortcut.Common.Remove` shortcut
- Drop the previous custom `opt+d` shortcut from the Delete Note action

## [Add Open Action Shortcuts] - 2026-07-18

- Add keyboard shortcut to the "Open in Default App" action
- Assign the common Open shortcut to the "Open in New Obsidian Tab" action

## [Add] - 2026-06-28

- Added vault path display to the Open Vault command

## [Fix] - 2026-05-05

- Fix vault auto-discovery on Windows and Linux by reading `obsidian.json` from the per-platform Obsidian config dir

## [Fix] - 2026-04-10

- Fix Open in New Obsidian Tab failing on Windows due to path separator handling

## [Wikilink Actions] - 2026-04-07

- New: Copy Wikilink — copies `[[Note Title]]` to clipboard (⌥W)
- New: Paste Wikilink — pastes `[[Note Title]]` into the focused app (⌥⇧W)

## [Silent Mode No Longer Activates Obsidian] - 2026-03-31

- Fix: Append to Daily Note, Append Task, and custom actions with silent mode enabled no longer bring Obsidian to the foreground
- Fix: Multi-vault Append Task was missing the silent flag, causing Obsidian to always activate on vault selection
- Uses macOS `open -g` (background flag) instead of Raycast `open()` when silent mode is on

## [Bugfix] - 2026-03-18

- Fixes a bug where the extension was failing after initial install

## [AI Search Tool Content Search Parameter] - 2026-02-16

- Add searchContent parameter to searchNote AI tool for controlling search mode
- Enable content and tag search capabilities in AI tools
- Default searchContent to true for comprehensive search including file content and tag filtering

## [Custom Append Actions] - 2026-02-02

- Added "Run Custom Action" command to create reusable append templates
- Added support for dynamic date variables (e.g. `{year}`, `{date}`) in file paths
- Added Import/Export functionality for sharing custom actions
- Added support for "Pre-fill" or "Capture" modes in custom actions

## [New Open Workspace command, Callout Support, Copy Files Action] - 2025-12-25

- Adds new Open Workspace command that shows a list of all workspaces in your vault. Requires advanced URI plugin and workspaces core plugin to be enabled
- Adds callout support by rendering them as quotes with emojis
- Adds "Copy File Path" action (opt + shift + c) to notes, vaults, and media items
- Fixes bookmarked notes not shown in the menubar
- Fixes Create Note AI tool prepending "undefined" to all notes
- Improved test coverage to 83%

## [Welcoming AI, Sort Notes, Better Tag Search, Code Improvements] - 2025-12-16

- Adds new syntax to search for tagged notes: "tag:someTag". This can be used in combination with a normal search. For example "tag:someTag some text", this searches for notes with the tag "someTag" and then filters those notes with "some text"
- Adds new sorting orders: Relevance, File name (A to Z), File name (Z to A), Modified time (new to old), Modified time (old to new), Created time (new to old), Created time (old to new)
- Adds AI commands/tools for appending to notes, creating notes, opening notes, reading notes, searching notes, updating notes and finding vaults
- Adds Obsidian Canvas files
- Adds the option to auto-focus the content field in the Create Note command
- Improves memory usage during search by doing two-fold search, first on note metadata then on note content in a more memory efficient way
- Introduces a proper interface for the Obsidian app, many more tests and DOCUMENTATION.md, CONTRIBUTING.md, REFERENCE.md to help contributors
- Fixes a bug where templates would load selected text even when the template was not used
- Fixes several internal bugs
- REFERENCE.md was used to manually check the current state of the extension

## [Bug fixes] - 2025-06-10

- Fixes a bug, which create a tagged note a wrong way. Changes an order of properties block and note text

## [Chore: Fixing typos in the README] - 2025-05-14

## [Spring Cleaning] - 2025-04-05

- Closes Raycast after creating a note with the Create Note command
- Adds `{selection}` and `{selected}` templates to Create Note command which both get replaced by the currently selected text
- Fixes bug where a tag dropdown selection would reset after the Quick Look action
- Fixes bug where Obsidian bookmark groups would get overriden by the extension
- Change extension author

## [Prepend to Daily Note] - 2025-02-01

- Adds prepend option to Append to Daily Note

## [Bug fixes] - 2025-01-28

- Fixes locale bug on Append Task command
- Fixes issue where tags were being converted to lowercase

## [Task Creation Date] - 2024-12-03

- Tasks added now log the creation date.

## [Support for Fuzzy Search] - 2024-09-05

- Add option to use Fuzzy Search on notes search. Disabled by default in note search config.

## [Bugfix for nested bookmarks] - 2024-02-06

- Fixes a bug where nested bookmarks would not be displayed correctly in search

## [Support luxon formats in templates] - 2024-01-30

- Support luxon date and time format (e.g. dd, MM, YYYY,...) in templates

## [Fix Search Media HotKey bug] - 2024-01-26

- Checks for defined `searchArgument` in MediaGrid value before filtering

## [Copy Note Title action] - 2024-01-17

- Add `Copy Note Title` action

## [Bugfixes and cache behavior tweak] - 2023-11-19

- Will now skip the cache if the value is an empty array
- Fixes a bug where no default application crashes the extension
- Fixes a bug where deleting the vault config path can't find the notes

## [New features and bugfixes] - 2023-10-12

- Adds extension setting to open note in default application
- Adds quick actions to the Random Note command
- Adds support for using {content} in templates
- Adds config file name option to override `.obsidian` config file name

## [Update search starting sort] - 2023-10-12

- Search now shows the most recent notes first

## [Fix] - 2023-09-24

- Filter out vault paths that don't actually exist.

## [Menubar cache bug fixes] - 2023-09-15

- Fixes a bug where the cache fallback would crash the extension

## [Apply templates on task file name] - 2023-08-5

- The Append Task command will now apply template placeholders to file name for dynamic file names

## [Bug fixes] - 2023-07-20

- Fixes and issue where tags as objects would crash the plugin

## [Add week placeholder] - 2023-07-14

- Adds a {week} template placeholder (thanks @adamadamsmusic)

## [Fix] - 2023-06-19

- Fixed menubar icon for light backgrounds

## [Updated icons] - 2023-06-15

- Update extension icons to match the new [logo and brand guidelines](https://obsidian.md/brand)

## [Append Tasks and Update Bookmarks] - 2023-06-012

- Update Starred notes to Bookmarks
- Add `Append Task` command (thanks @mikejongbloet)

## [Several Quality of Life Improvements] - 2023-02-05

- Add `Silent Mode` preference for the `Append to Daily Note Command` which prevents the command from opening the daily note
- Unified several preferences to make them more consistent
- Automatically exclude files and folders from search that are excluded in Obsidian
- Add `Blank Note` preference to `Create Note` command which lets you create a blank note immediately
- Add `Create Note` action to `Search Note` command which lets you create a new note from the search results if it doesn't exist yet
- Remove `Pinned Notes` command
- Add `Starred Notes` command which lists all starred notes of a vault
- Update Raycast API to v1.47.0
- Rewrote parts of the codebase to improve maintainability

## [Fix] - 2022-11-29

- Fixed a bug where command executed with shortcut was not working

## [Append to Daily Note Command] - 2022-11-23

- Add `Append to Daily Note Command` which can append text to a daily note. Text can be appended to the end of the note or to a specific heading. It supports all templates. Contributed by @iancanderson.
- Fixed dropdown menu preventing search to function in newer Raycast versions
- Update to Raycast API v1.44.0

## [Fix] - 2022-11-18

- Fixed a bug where the searchbar text didn't update

## [Small fix] - 2022-10-28

- Fix command execution with shortcut not working

## [Copy Code Action, Show Mentioning Notes Action, Tag List, Open URL & More] - 2022-09-14

- Add `Copy Code` action which either copies a code cell to the clipboard or opens a list to select one of the code cells
- Add `Paste Code` action which directly pastes code cells
- Add `Show Mentioning Notes` action which shows all notes that mention the selected note
- Add tag list to metadata view
- Add an `Open URL` entry to metadata view which opens the url specified in the notes YAML frontmatter for `url`
- You can now search for mentioning notes in `Search Media` command to find media that has been mentioned in the query note
- Minor fixes

## [Search Media Command, Menu Bar Item, Command Arguments, Custom Icons & More] - 2022-08-15

- Add `Search Media` command which lets you search for media like images, video, audio or pdfs in your vault
- Add `Image Size` preference for `Search Media` command
- Add file type filter (`cmd + p`) for `Search Media` command
- Add `Quick Look` and `Open in Obsidian` actions for `Search Media` command
- Add Menu Bar Item that lets you interact with your pinned notes or open a daily note
- Add Command Arguments for `Search Note`, `Search Media` and `Pinned Notes` command for quicker searches
- Add `Open in new Pane` action if advanced-uri plugin is installed for Obsidian
- Add a custom Obsidian icon for `Open in Obsidian` actions and the new Menu Bar Item
- Improve overall performance by caching the vaults content
- If full content search is activated in preferences you can now search for paths
- Minor fixes

## [Tag Filter, Markdown Controls for Edit Note, Templates for Append Action & More] - 2022-07-11

- Add tag filter to filter results in `Search Note` and `Pinned Notes` command by tags (YAML frontmatter and inline)
- Add `Random Note` command which opens a random note in Quick Look (all actions available)
- `Edit Note` action now supports markdown controls (e.g. `cmd + b` for bold and `cmd + i` for italic)
- `Append to Note` and `Append Selected Text to Note` actions now support all templates
- Add template preference for both `Append to Note` and `Append Selected Text to Note` actions
- Use `{content}` for `Append Selected Text to Note` action
- Add templates `{\n}`, `{newline}`, `{nl}` for new line
- Add shorter template `{clip}` for clipboard
- Add `Default Content` and `Fill Form with Default Values` settings for `Create Note` command
- Add `Show in Finder` action for all vault selection lists
- Minor fixes

## [Edit Note Action, Clipboard Template] - 2022-07-01

- Add `Edit Note` action to `Search Note` and `Pinned Notes` command which lets you edit a note
- `Edit Note` action supports templates
- Add `Reset Pinned Notes` action for `Pinned Notes` command
- Add `Delete Note` action to `Search Note` and `Pinned Notes` command which lets you delete a note
- Add `{clipboard}` to available templates
- Update store images
- Migrate to Raycast API v1.37.0
- Minor fixes

## [Full Content Search, Metadata View, Templates & More] - 2022-06-20

- Add full content search to `Search Note` and `Pinned Notes` command
- Add metadata view for notes in `Search Note` and `Pinned Notes` command
- Add templates for `Create Note` command that can be used in the notes name and content
- Add `Show in Finder` action to `Search Note`, `Pinned Notes` and `Open Vault` commands
- Vaults will now be found automatically
- Fix performance issues
- Migrate to Raycast API v1.36.0

## [New command, Detail View & More] - 2022-05-02

- Add `Pinned Notes` command which lists all pinned notes of a vault
- Add `Pin Note` action to `Search Note` command which pins a note
- Add `Unpin Note` action to `Search Note` command which unpins a note
- Add detail view for notes in `Search Note` and `Pinned Notes` command
- Add option to hide LaTeX in Quick Look and detail view
- Add customizable folder actions for `Create Note` command (quickly create a note in a folder)
- Add option to open note on creation for `Create Note` command
- Add option to specify default name for notes without name for `Create Note` command
- Commands with only one vault will now trigger directly without prior selection
- Minor fixes

## [New command & Action for Search Command] - 2022-04-01

- Add `Daily Note` command, opens or creates new daily note
- Add `Append Selected Text to Note` action for search command
- Restructure entire codebase

## [Minor Fixes] - 2022-02-10

- Fix a bug that could cause crashes on new installs
- Add better error handeling
- Corrected typo in settings

## [New Command & Actions for Search Command] - 2022-01-18

- Add `Create Note` command, lets you create new notes
- Add `Copy Obsidian URI` action for `Search Note` command
- Add `Copy Obsidian markdown link` action for `Search Note` command
- Vault path is now a general extension setting
- Minor fixes

## [New Command & Primary Action] - 2022-01-04

- Add `Open Vault` command, lets you switch quickly between different vaults
- Add option to select a primary action for `Search Note` command
- Several fixes for faster search times

## [Add Obsidian] - 2021-12-11

Initial version
