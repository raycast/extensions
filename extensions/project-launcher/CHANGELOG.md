# Project Launcher Changelog

## [Initial store release] - {PR_MERGE_DATE}

- One search bar for recent projects from VS Code, Cursor, Windsurf, VSCodium and Winc
- Index extra folders from preferences, with results ranked by frecency
- Open a project in the default editor, an alternate editor, a terminal or the file manager
- Bundled source icons, and per-platform shortcuts and defaults on macOS and Windows

## [Command renamed] - 2026-12-04

- The command is now `project-launcher` end to end: `name` in the manifest, the
  entry file `src/project-launcher.tsx` and the root component `ProjectLauncher`.
  The registered title already read "Project Launcher", so the internal
  identifier finally matches it
- Hotkeys, aliases and frequency history bound to the old `search-projects` id
  are not carried over; rebind them once in Raycast
- Directory scanning badges use a bundled folder icon instead of a coloured tag

## [Windows support] - 2026-12-04

- Shortcuts are declared per platform (`cmd` → `ctrl`, `opt` → `alt`); they were
  `cmd`-only before and did not bind on Windows
- Preference defaults are declared per platform instead of macOS-only paths, so
  a Windows install no longer starts with unresolvable editor and terminal defaults
- Terminals on Windows are spawned with the project as their working directory:
  `wt.exe <dir>` and `cmd.exe <dir>` do not accept a directory argument
- The `sqlite3` CLI fallback is skipped on Windows, where only `node:sqlite`
  exists; an unreadable database is now reported instead of an empty list
- Remote workspaces are reopened through the protocol handler on Windows
- "Show in Finder" becomes "Show in File Explorer" there
- Source apps match Windows display names and executables, not only bundle IDs

## [Bundled source icons] - 2026-12-04

- Source badges show the editor's own logo instead of a text tag
- Icons ship in `assets/` (128×128 PNG) and are declared by each source, so no
  lookup of installed applications happens at runtime
- Directory scanning keeps its coloured tag, as it has no app of its own

## [Winc support] - 2026-12-04

- Added Winc as a data source, reading the `recent` list from
  `~/Library/Application Support/winc/state.json`
- New `sourceWinc` preference, enabled by default

## [Source registry] - 2026-12-04

- Data sources are a registry: each source owns its id, label, badge colour,
  preference key, editor identity and loader in `src/sources`
- Adding an editor is now one file plus one line in `sources/index.ts`; badge
  order, `SourceId`, labels, colours and preference wiring are derived
- Removed the central `lib/editor-config.ts` and `lib/editor-projects.ts` tables
- Fixed a reversed dependency: preference parsing no longer imports from `sources/`

## [Initial Version] - 2026-12-03

- Unified search across the recent projects of VS Code, Cursor, Windsurf and VSCodium
- Optional directory scanning with stack detection (`.git`, `package.json`, `Cargo.toml`, …)
- Frecency ranking with fuzzy search over project names and paths
- Open in editor, alternate editor, terminal, Finder, or any app via _Open With_
- Pin projects, copy path, copy name, refresh
