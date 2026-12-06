# Manage Tags in Things

Browse, create, rename, reparent, merge and delete [Things 3](https://culturedcode.com/things/) tags from Raycast, and find tags you no longer use.

## Requirements

- Things 3 for Mac.
- Permission for Raycast to control Things. macOS asks the first time a command runs. If you declined, turn it back on in **System Settings → Privacy & Security → Automation → Raycast → Things3**. The extension's error message has a button that opens that page.

## Commands

### View Tags

Lists every tag with its parent chain (`Desk > Work`).

- **Counts:** each tag shows how many items (to-dos, projects and areas, including the Logbook and Trash) carry it. Tags with child tags also show their child tag count, their direct items, and the items that carry any of their child tags.
- **Filter:** All, Used, Unused, Root Level or No Children. A tag counts as used when it or any of its child tags is on an item.
- **Sort by…** (⌥⌘S): Name, Things Order or Usage.
- **Show Child Tags** (⌘→) opens the list for a tag's child tags; ⌘← or Esc goes back.
- **Edit Tag** (↵) renames a tag or moves it under another parent.
- **Open in Things** (⌘↵) shows the tag in Things.
- **Merge into…** (⇧⌘M) and **Delete Tag** (⌃X), described below.

### Create Tag

Creates a tag, optionally under a parent tag. Names must be unique (ignoring case) and can't contain commas, because Things stores an item's tags as a comma-separated list.

## Good to know

- **Moving a tag to the top level rebuilds it.** Things' scripting can set a tag's parent but can't clear it. So the extension creates a new top-level tag, moves the old tag's items and child tags onto it, deletes the old tag, and gives the new one the old name and keyboard shortcut. Items and child tags are kept; the tag's internal ID and its position in Things' tag order change.
- **Delete Tag also deletes its child tags.** The confirmation lists them and says how many items lose a tag.
- **Merge into…** tags every item of the source tag with the target instead, moves the source's child tags under the target, then deletes the source.
- Things has no undo for these changes when they're made through scripting.
