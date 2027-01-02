# App Folders Changelog

## [Workspace Power Features] - {PR_MERGE_DATE}

- Create a new folder directly from currently running apps (`⇧⌘N` / `Ctrl+Shift+N`) from **All App Folders** (automatically filtering out hidden system daemons on macOS and background processes on Windows)
- Exclude individual items from **Open All Apps in Folder** via the item action menu or Edit Item form
- Add **Force Quit** for a single app or all running apps in a folder (with destructive confirmation dialog) plus clearer feedback when graceful quit fails
- Pick a specific browser per HTTP(S) URL item (`Open With Browser`, including UWP browser resolution on Windows) and cache website favicons locally for both item icons and 2×2 folder previews
- Add custom comma-separated **Search Keywords** on items for faster filtering across folders
- Duplicate entire folders (`⌘D` / `Ctrl+Shift+D`) and simplify item menus by removing move-to-folder actions
- Switch any folder between **Grid View** and detailed **List View** (`⇧⌘G` / `Ctrl+Shift+G`), and customize grid density (`4`, `5`, `6`, or `8` columns) in extension preferences
- Export backups directly to `.json` files (with overwrite confirmation and Reveal in Finder / File Explorer) and import backups from either a `.json` file or pasted JSON
- Resolve symlinks before macOS icon extraction to avoid shortcut arrow badges on apps such as Safari

## [Windows Support] - 2026-12-02

- Add full Windows support
- Discover Windows `.exe`, Start Menu `.lnk`/`.appref-ms`, and Microsoft Store/UWP (`shell:AppsFolder`) applications
- Extract 256×256 transparent PNG icons and render 2×2 folder previews natively on Windows via Shell API & `System.Drawing`
- Support running-app detection, window closing (`CloseMainWindow` via `Alt+Q` / `Alt+Shift+Q`; apps running as Administrator on Windows cannot be quit), and adding individual files (such as PDFs and documents) alongside apps, links, and File Explorer / Finder folders (`⌘O` / `Ctrl+O`)
- Provide Windows default `Utilities` seed apps (`Calculator`, `Task Manager`, `Notepad`, `Command Prompt`) and platform-specific keyboard shortcuts

## [Recursive App Discovery & Workspace Upgrades] - 2026-11-30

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
