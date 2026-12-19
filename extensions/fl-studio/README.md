# FL Studio for Raycast

Find, open, and preview FL Studio projects and audio files on macOS and Windows.

## Commands

| Command | What it does |
| --- | --- |
| **Open Latest Project** | Opens the most recently modified discovered `.flp` across your locations. |
| **Search Projects** | Searches and filters projects by location, favorites, or tag with a dedicated **Pinned** section, opens project directories (`Cmd+Enter` / `Ctrl+Enter`) or project audio (`Cmd+G` / `Ctrl+G`), opens specific `.flp` versions (including custom nested subfolders), inspects `.flp` metadata, moves projects between locations, and organizes projects with pins, favorites, and custom tags. |
| **Browse Audio** | Recursively searches audio files with Clipboard-History-style actions (`Enter` pastes to the active app, `Cmd+Enter` / `Ctrl+Enter` copies to clipboard, `Opt+Enter` / `Alt+Enter` pastes and keeps Raycast open), previews files with Raycast Quick Look (`Cmd+Y` / `Ctrl+Y`), opens in the default app, and jumps directly to the associated project (`Cmd+G` / `Ctrl+G`). |

## Setup

Zero configuration is required for most FL Studio installs:

1. **Automatic folder detection** reads FL Studio's configured Projects / User data folder (from `~/Library/Preferences/Image-Line/reg.xml` on macOS or `HKCU\Software\Image-Line` in the Windows Registry) and falls back to `Documents/Image-Line/FL Studio/Projects`.
2. **Optional override**: If FL Studio's folder cannot be detected automatically—or you want a different primary folder—set **FL Studio Projects Folder** in Extension Preferences.
3. **Scan Renders Folder**: Enabled by default in Extension Preferences so FL Studio's `Renders` subfolder inside project folders appears in **Browse Audio** (while built-in asset folders like `Audio`, `Samples`, `Backup`, `Recorded`, and `Sliced audio` stay excluded). Uncheck it to scan only project-root bounces and your own custom subfolders.
4. **Additional folders**: Open **Manage Locations** from the action panel inside **Search Projects** or **Browse Audio** to add external drives, cloud-synced folders, or sample libraries, or move projects between locations before removing a folder.
5. Make sure FL Studio is the default app for `.flp` files so Raycast can open projects directly.

### macOS Notes

- **Files & Folders permission**: If macOS blocks access to a folder (`EPERM` or `EACCES`), allow Raycast under **System Settings > Privacy & Security > Files and Folders**, then refresh.
- **Case-insensitive Unicode matching**: Location and project matching folds case and normalizes Unicode to NFC so projects stay linked cleanly on APFS.
- **iCloud Drive evicted files**: Metadata reads check for dataless files (`blocks === 0` and `size > 0`) before opening them and show **Not downloaded** instead of triggering silent downloads.

## Audio Preview

- **macOS & Windows**: Native Raycast Quick Look (`Cmd+Y` on macOS, `Ctrl+Y` on Windows) for inline file preview, plus `Open in Default App`.

## Privacy

All scanning, metadata parsing, and audio preview playback run locally. The extension stores locations and project organization data in Raycast local storage and sends no telemetry or network requests.
