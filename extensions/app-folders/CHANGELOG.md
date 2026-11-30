# App Folders Changelog

## [Recursive App Discovery & Workspace Upgrades] - {PR_MERGE_DATE}

- Find apps inside subfolders (like `/Applications/Folder/Subfolder/App.app`) by combining Raycast's app index with recursive directory scanning (fixes #34153)
- Create Quicklinks (`⇧⌘L`) to open any folder beyond the 5 built-in shortcut slots
- Launch everything in a folder at once (`⇧⌘↵`), quit all running apps in a folder (`⌥⇧Q`), or quit a single running app (`⌥Q`)
- Sort folder items by Manual Order, Most Used, Recently Launched, or Name (`⇧⌘S`) with automatic launch tracking
- Show green dots on running apps and orange warnings with one-click cleanup for missing or moved items
- Add links/URLs (`⌘U`) and Finder folders alongside `.app` bundles (`⌘O`), with customizable item names and icons (`⇧⌘E`)
- Allow custom folder images and emoji prefixes to be used together without overwriting each other
- Fix app icon extraction fallback for modern macOS `Assets.car` bundles, preserve aspect ratio for non-square custom icons, update the sample `DEMO` folder icon, and speed up loading with in-memory caching and fast process checks

## [Initial Version] - 2026-11-20

- Initial release of App Folders extension for Raycast
- Smartphone-style app grouping in a unified 6-column grid view
- Dynamic iOS/Launchpad-style 2×2 frosted glass squircle container previews
- Dedicated shortcut slots (Slots 1–5) and quick hotkey launching (`⌘1`–`⌘9`)
- Batch launch all applications in a folder simultaneously with `⇧⌘↵`
- Inter-folder application moving with `⇧⌘M`
- Toggleable `⌘1`–`⌘9` shortcut badges beneath items (`⇧⌘H`)
- Full configuration backup and restore via JSON
- Custom folder icon support: custom emojis, local image files (`.png`, `.icns`, `.ico`), and preset graphics
- Automatic background caching and high-resolution icon extraction from native macOS `.app` bundles
