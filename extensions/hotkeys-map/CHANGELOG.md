# Raycast Hotkeys Map Changelog

## [Security and stability improvements] - {PR_MERGE_DATE}

- Fix an issue that prevented the keyboard and its controls from loading in the interactive viewer.
- Store the MCP bearer token in a Raycast password preference and restrict sync to the local Raycast MCP server.
- Validate saved data and exports, protect local snapshot files, and restrict which links the viewer can open.
- Warn when an unreadable saved map is replaced by a backup or the starter map.

## [Initial Version] - 2026-12-03

- Interactive macOS keyboard visualizer (ANSI & ISO layouts; MacBook, TKL, and Full Numpad profiles) with color-coded groups and exact modifier filtering
- Hyper Key support (`⌃⌥⌘` / `⌃⌥⇧⌘`) with distinct visual highlights for the mapped Hyper Key vs. underlying base modifiers
- Key Inspector with inline renaming, group reassignment, direct key rebinding & clearing, and ergonomic group-aware binding suggestions
- Conflict Resolver with duplicate detection, macOS & multi-app layer overlaps (native macOS system & running app menu bar scanning, plus VS Code / Cursor / Obsidian JSON import)
- Shortcut Practice Flashcard Trainer, Ergonomics & Hand-Balance Dashboard, Free Keys drafting mode, Heatmap, Aliases audit, Command Palette (`⌘K`), SVG Export, JSON Import/Export, and Print / PDF cheat sheet
- Optional Raycast MCP Server live sync & direct rebind application (Raycast Pro)
- Native Keyboard Map, Free Keys, and Heatmap views with direct keyboard shortcuts for switching views and filtering modifiers
- Search shortcuts by command name, alias, or exact key combination using symbols or modifier names
- SVG exports respect the current view, layout, and keyboard profile, including arrow keys, function keys, and the numpad
- Quick-glance Hotkeys Menu Bar opens the selected shortcut or alias directly in Raycast
