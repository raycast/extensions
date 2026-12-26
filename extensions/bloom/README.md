# Bloom

Control and navigate [Bloom](https://bloomapp.club), the macOS file manager, directly from Raycast.

> **Note:** Bloom is a paid macOS app with a 7-day free trial, followed by a one-time license. See the [Bloom pricing page](https://bloomapp.club/#pricing) for details.

## Requirements

- macOS
- [Bloom](https://bloomapp.club) installed on your Mac
- Automation permission for Raycast to control Bloom via AppleScript (macOS will prompt on first use)

## Commands

### Windows

Search and manage open Bloom windows, displaying each window's title, root directory, and pane layout icon.

- **Activate Window**: Bring the selected Bloom window to the front.
- **Adjust Layout** (`⌘L`): Change the window's split-pane layout from a submenu of all 12 layouts.
- **Copy Directory Path** (`⌘⇧C`) / **Show in Finder** (`⌘⇧F`): Quickly act on the window's root directory.

### Workspaces

Search and manage saved Bloom workspaces with visual layout indicators.

- **Open Workspace**: Open in the default target, a **New Window** (`⌘N`), or a **New Tab** (`⌘T`).
- **Duplicate Workspace** (`⌘D`): Create a copy of an existing workspace under a new name.
- **Remove Workspace** (`⌃X`): Permanently delete a workspace after confirmation.

### Directories

List opened directories and panes grouped by Bloom window.

- **Activate Pane**: Focus the target pane in Bloom.
- **Navigate Pane to Folder** (`⌘G`): Pick a folder to navigate that pane directly.
- **Directory Actions**: Copy the path (`⌘⇧C`), show in Finder (`⌘⇧F`), or open in a **New Window** (`⌘N`) or **New Tab** (`⌘T`).

### Selected Files

View and act on files and folders currently selected in the frontmost Bloom window.

- **Copy Path**: Copy the selected item's path, or **Copy All Paths** (`⌘⇧C`) when multiple items are selected.
- **Open** / **Open With** (`⌘O`): Open the selected item in its default app or another app.
- **Show in Finder** (`⌘⇧F`) / **Reveal in Bloom** (`⌘B`): Locate the item in Finder or Bloom.

### Adjust Layout

Switch the split-pane layout of the frontmost Bloom window across all 12 supported layouts:

- **1 Pane**: Single
- **2 Panes**: Left 1 / Right 1, Top 1 / Bottom 1
- **3 Panes**: Left 1 / Middle 1 / Right 1, Top 1 / Middle 1 / Bottom 1, Left 1 / Right 2, Left 2 / Right 1, Top 1 / Bottom 2, Top 2 / Bottom 1
- **4 Panes**: Horizontal 4x1, Vertical 4x1, 2x2 Grid
