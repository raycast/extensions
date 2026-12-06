# Preview++

Search and open your **Preview++** workspaces, workspace groups (`Workspace >> Group`), and independent groups.

## Choose Your Branch

- **Raycast**: Use the [`main` branch](https://github.com/CptChangotra/raycast-previewplusplus/tree/main) (or install directly from the Raycast Store).
- **Tinycast**: Use the [`tinycast` branch](https://github.com/CptChangotra/raycast-previewplusplus/tree/tinycast) for the zero-dependency Tinycast build and installer.

## Requirements

- **macOS**
- **[Preview++](https://github.com/CptChangotra/PreviewPlusPlus)** (`>= 0.2.1`) installed locally, with `previewplusplus://` deep-link support or the `ppp` CLI.
- Reads local Preview++ state from `~/Library/Application Support/PreviewPlusPlus/preview_plusplus.sqlite`.

## Commands

| Command                     | Description                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Open Workspace or Group** | Unified searchable launcher across Workspaces, Workspace Groups, and Independent Groups, with a type filter dropdown and drill-down into each workspace's groups and saved open tabs. |
| **Open Workspace**          | Browse and open saved Preview++ workspaces, reveal workspace folders in Finder, or copy folder paths and IDs.                                                                         |
| **Open Group**              | Browse Workspace Groups and Independent Groups, with a scope filter dropdown (`All Groups`, `Workspace Groups`, `Independent Groups`) and quick opening of the parent workspace.      |

## Keyboard Shortcuts

- `⏎` — Open workspace or group (respects **Default Open Behavior**)
- `⌘⏎` — Open in a new Preview++ window
- `⌘O` — Open parent workspace (from a Workspace Group)
- `⌘⇧F` — Show folder in Finder (when linked to a folder)
- `⌘⇧C` — Copy folder path
- `⌘R` — Refresh workspaces and groups

## Preferences

- **Default Open Behavior**: Choose whether pressing `⏎` switches the active Preview++ window (**Switch Active Window**, default) or opens a new window (**Always Open New Window**). Pressing `⌘⏎` always opens in a new window.
