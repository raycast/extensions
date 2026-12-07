# Folmatic Changelog

## [Link Key, Safer iTerm Paths and Download Prompt] - {PR_MERGE_DATE}

- Links to Folmatic carry the app's link key, so commands from Raycast run without the app asking first.
- When Folmatic isn't installed, the command says so and offers its download page instead of doing nothing.
- Opening a folder in iTerm quotes its path safely, whatever characters the folder name contains.
- `addfav` keeps `favorites.yaml` a symlink when it is one, and updates the file it points to.

## [Initial Version] - {PR_MERGE_DATE}

- One command, **Folmatic**, reaches every feature: type a feature and its arguments (`fav dow`, `open ~/Code`, `search readme in ~/Code`) and it runs at once, or browse the menu of features.
- Lists of the open tabs, recent folders, favorites, tab sets, recent downloads, saved searches, tags, the current selection, new-file templates, the Collection, servers, pane layouts, Batch Rename and Image Converter presets, Automation rules, Settings sections and the YAML settings files, all read live from the app's own files.
- Every list item has the same actions: open, open in a new tab or window, reveal, Folmatic's terminal, an iTerm tab and copy path.
- `open`, `newtab`, `newwin`, `reveal`, `find`, `term` and `iterm` complete paths as you type; relative paths are resolved in Folmatic's current folder, and `open` without a path uses a path on the clipboard.
- `front` reveals the front app's document, `latest` the newest download, and `copy` copies the current folder's path.
- `addfav` adds the current or a typed folder to the favorites, keeping the file's comments and a backup.
- `cmd` lists every app command with its shortcut, once per choice and per item of your settings, and runs it with arguments (`cmd sort.by key=size`).
