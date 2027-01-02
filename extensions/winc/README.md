# Winc

Open files and folders in [Winc](https://winc.si/) or find recent projects and check their Git status.
This community extension requires Winc on macOS.

## Open with Winc

Select one or more files or folders in Finder or Path Finder, then run **Open with Winc** in Raycast.
You can assign the command a hotkey to skip Raycast search.
If nothing is selected or another app is active, the command opens Finder’s current folder.
macOS may ask you to allow Raycast to control Finder or Path Finder.

## Search Recent Projects

1. Open at least one local folder in Winc.
2. Search for **Winc** in Raycast and run **Search Recent Projects**.
3. Type part of an alias, folder name, or path. Press Return to open the selected folder in Winc.

The list follows Winc’s recent project order. Each row shows the last two directory names.
Hover over the path to see the full location.

## Give a project an alias

Select a folder and press **⌘ E**. Enter an alias and press **⌘ Return** to save.
For example, label `shop/api` as **Checkout API**. Both the alias and original name remain searchable.
Clear the field and save to restore the folder name. Press Escape to cancel editing.

## Read Git status

The list loads before Git checks finish. Each time you run the command, the extension checks
up to four folders at a time.

- A green check means the working tree is clean. A detached HEAD shows a short commit ID.
- An orange count includes staged, unstaged, and untracked entries. An untracked folder can count as one entry.
- A red count shows conflicts. Hover over it to see the total number of changes.
- `↑2 ↓1` means two commits ahead of and one behind the locally recorded upstream. The command never runs `git fetch`.

Folders outside a Git working tree have no badge. If Git is unavailable or a check fails or takes
longer than four seconds, the folder still opens normally.

Git is optional. The extension checks the developer directory selected by `xcode-select -p` and uses
its Git executable directly. If Xcode or Command Line Tools are unavailable, Git badges are hidden.

## Data and troubleshooting

**Search Recent Projects** reads the `recent` array in `~/Library/Application Support/winc/state.json`.
Winc manages this file. The extension skips duplicates and inaccessible folders, and never edits the history.
If reading the history fails, choose **Retry** (⌘ R) to reload it without leaving the command.
If the list is empty, open a local folder in Winc and run the command again.
Winc’s internal file format may change. This extension was tested with Winc 0.4.0.

Aliases are stored in Raycast’s LocalStorage by absolute path. Moving a project requires a new alias.
The extension does not upload your history or run analytics. Hide private paths, aliases, and branch
names before sharing screenshots or error messages.
