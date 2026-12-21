# Changelog

## [December 2026 Shortcuts Update] - {PR_MERGE_DATE}

### Fixed

- Text alignment now uses `Cmd+Alt+L / T / R / J` (was `Cmd+Shift+…`, which clashed with Lock/Unlock and Paste to Replace)
- Show Outlines is now `Cmd+Shift+O`, Layout Guides `Shift+G`, Pixel Grid `Shift+'`, Pixel Preview `Ctrl+P` (macOS)
- Zoom to 100% is `Shift+0`; frame navigation is `N` / `Shift+N`, pages are `Page Up` / `Page Down`
- Go to Main Component is `Ctrl+Alt+Cmd+K` (was a duplicate of Detach Instance)
- Quick Actions on Windows is `Ctrl+/`; Keyboard Shortcuts panel on macOS is `Ctrl+Shift+?`
- Select Parent is `Shift+Enter` (was `Escape`)
- Windows: Distribute and Tidy Up use `Ctrl+Alt+Shift+H / V / T`
- Replaced the made-up Auto Layout alignment chords with the real alignment-box keys (arrows, `W/A/S/D`, `B`, `X`)
- Removed shortcuts that no longer exist in Figma (Inspect panel `Alt+0`, Reset Instance, Team Library `Cmd+Alt+O`)
- Searching by category name now works (category is included in the search keywords)
- Users who still had the removed Linux option selected now fall back to Windows keys

### Added

- Actions menu, Dev Mode, Measurement, Annotation, Section, Run Last Plugin
- Boolean operations, Outline Stroke, Suggest Auto Layout, Quick Insert, Libraries
- Paste to Replace, Copy as PNG, Select Matching Layers, Font Weight, lists, rotation and more (170+ total)

## [Complete Figma Shortcuts List] - 2026-07-02

### Changed

- Remove Linux platform option (Figma has no native Linux client)
- Expand shortcut coverage to 140+ entries across 12 categories
- Add 4 new categories: Shape, Selection, Cursor, Transform
- Fix duplicate "Crop image" / "Ignore constraints" entries — merged into one
- Fix duplicate "Show Assets Panel" / "Assets Panel" entries — removed redundant one
- Fix duplicate "Show/Hide left panel" entry — removed redundant one
- Fix duplicate "Select All in Frame" / "Select All Matching" entries — removed incorrect `Cmd+Alt+A` mapping for Select All in Frame
- Consolidate all opacity shortcuts (0–100%) into Transform category
- Add metadata screenshots

## [1.0.0] - 2024-03-20

### Added

- Initial release
- Search and browse 95+ Figma keyboard shortcuts across 8 categories
- Platform support: display shortcuts in macOS, Windows, or Linux format
- Copy shortcut keys or action name to clipboard
