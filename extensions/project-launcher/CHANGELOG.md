# Project Launcher Changelog

## [Initial store release] - {PR_MERGE_DATE}

- Search recent projects from VS Code, Cursor, Windsurf, VSCodium and Winc, plus folders you choose to index, from one list
- Deduplicate the same folder opened in several editors, with each editor's bundled logo as a badge; remote workspaces (SSH, WSL, dev containers) included
- Rank results by frecency and fuzzy search over names and paths, with pinned projects on top and the last opened project first while browsing
- Open in the default or alternate editor, a terminal, the file manager, or any app via _Open With_ — with per-platform shortcuts and defaults on macOS and Windows
- Remove a project from an editor's own recent history, pin or unpin it, copy its path or name, and refresh
- Remove projects from several editors at once, with confirmation before any history is edited
