# Manage Tags in Things Changelog

## [Initial Version] - {PR_MERGE_DATE}

- View Tags lists every Things tag with its parent chain, child tag count and item count; tags with child tags also show direct items and items via child tags
- Filter by All, Used, Unused, Root Level or No Children, each showing how many tags match; a tag counts as used when it or any of its child tags is on an item, Logbook and Trash included
- Sort by Name, Things Order or Usage (⌥⌘S), remembered between sessions
- Show Child Tags (⌘→) opens the list scoped to a tag's child tags; ⌘← or Esc goes back
- Edit Tag (↵) renames a tag or moves it under another parent, including back to the top level
- Create Tag command creates a tag, optionally under a parent; names must be unique and can't contain commas
- Merge into… (⇧⌘M) moves a tag's items and child tags to another tag, then deletes it
- Delete Tag (⌃X) deletes a tag and its child tags after confirming how many items lose them
- Open in Things (⌘↵) shows the tag in Things
