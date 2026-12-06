# AGENTS.md — Preview++ for Raycast & Tinycast

Guidance for AI coding agents working in `raycast-previewplusplus`.

## 1. Goal & Context

This repository implements the official **Preview++** extension for both **Raycast** and **Tinycast**, inspired by Obsidian's Raycast extension.

Its core purpose is to let users search and open Preview++ **Workspaces**, **Workspace Groups**, and **Independent Groups** directly from their launcher, without having to navigate folders manually or hunt through open windows.

### Exposed Commands (`package.json`)
| Command Name | Title | Purpose |
| --- | --- | --- |
| `open-workspace-or-group` | **Open Workspace or Group** | Unified searchable launcher across workspaces, workspace groups, and independent groups, with a type filter dropdown and drill-down (`Action.Push`) into a workspace's groups and open tabs. |
| `open-workspace` | **Open Workspace** | Dedicated list of saved Preview++ workspaces sorted by `sort_order ASC, last_opened_at DESC`, with actions to open (`⏎`), open in a new window (`⌘⏎`), browse groups/tabs, or reveal folder in Finder. |
| `open-group` | **Open Group** | Dedicated list split into **Workspace Groups** (`Workspace >> Group`) and **Independent Groups**, with scope filter dropdown and quick **Open Parent Workspace** (`⌘O`). |

---

## 2. Repository Structure & Build Model

This repo supports two targets simultaneously:

1. **Raycast (`src/`)** — Standard TypeScript + React (`@raycast/api`) extension compatible with `ray develop`, `ray build`, `ray lint`, and the Raycast Store:
   - `src/lib/previewPlusPlus.ts` — SQLite reader, path/color helpers, `ppp` CLI + `previewplusplus://` launcher helpers.
   - `src/components/PreviewItems.tsx` — Shared `WorkspaceListItem`, `GroupListItem`, `WorkspaceGroupsDetailView`, `PreviewEmptyState`.
   - `src/open-workspace-or-group.tsx`, `src/open-workspace.tsx`, `src/open-group.tsx` — Raycast command entrypoints.
2. **Tinycast (`tinycast-dist/` + `scripts/`)** — Zero-dependency CommonJS JavaScript bundles executed directly by Tinycast's built-in `RaycastRuntime.generated.js` (usable even on Macs where Node/npm is not installed):
   - `scripts/build-tinycast.py` — Generates standalone CommonJS bundles (`tinycast-dist/*.js`) matching `package.json` command names.
   - `scripts/install-tinycast.sh` — Rebuilds `tinycast-dist/*.js` and installs `package.json`, `assets/`, and `tinycast-dist/*.js` into:
     `~/Library/Application Support/com.abueammar.tinycast/extensions/previewplusplus/`

**Critical maintenance rule**: Whenever you change UI or logic in `src/`, update `scripts/build-tinycast.py` identically, regenerate `tinycast-dist/*.js`, verify JS syntax, and run `./scripts/install-tinycast.sh` (and `npm run build` / `ray lint` if Node is available).

---

## 3. How Preview++ Works

Preview++ (`../preview++`, bundle ID `com.previewplusplus.app`) is a macOS SwiftUI + AppKit native document workspace for PDFs, Markdown notes, EPUBs, and images.

### Domain Concepts
- **Workspaces (`workspaces`)**: Persistent study/reading environments optionally linked to a folder (`root_path`), styled with a `WorkspaceColor` (`sage`, `slate`, `ocean`, `sand`, `lavender`, `rose`, `amber`, `mist`), and holding persistent tabs (`workspace_tabs`) and split panes (`workspace_split_panes`).
- **Groups (`workspace_groups`)**: Curated collections of document paths (`group_files`) with their own tab/pane state (`group_tabs`, `group_split_panes`).
  - **Workspace Group** (`workspace_id != NULL`): Scoped under a parent workspace and displayed as `<Workspace Name> >> <Group Name>`.
  - **Independent Group** (`workspace_id == NULL`): Standalone file collection independent of any workspace directory.
- **Active State**: Stored in `app_settings` (`last_workspace_id`, `last_group_id`). A workspace is active when `last_workspace_id == ws.id` and `last_group_id` is absent/null.

### SQLite Database Schema (Read-Only Access)
Preview++ stores state at:
```text
~/Library/Application Support/PreviewPlusPlus/preview_plusplus.sqlite
```

This extension queries SQLite via `/usr/bin/sqlite3 -readonly -json` (standard macOS system binary, zero native Node addon dependencies, non-blocking alongside a live Preview++ process).

Key tables/columns relied upon:
- `workspaces`: `id`, `name`, `root_path`, `color`, `created_at`, `last_opened_at`, `sort_order`
- `workspace_tabs`: `id`, `workspace_id`, `file_path`, `title`, `kind`, `order_index`
- `workspace_groups`: `id`, `name`, `workspace_id`, `color`, `created_at`, `last_opened_at`, `sort_order`
- `group_files`: `group_id`, `file_path`, `order_index`
- `group_tabs`: `id`, `group_id`, `file_path`, `title`, `kind`, `order_index`
- `app_settings`: `key`, `value` (`'last_workspace_id'`, `'last_group_id'`)

Always gracefully handle a missing database file (`fs.existsSync(DB_PATH) === false`) with `PreviewEmptyState` offering an **Open Preview++** action.

### Launching & Switching Targets (`ppp` CLI + `previewplusplus://`)
Preview++ supports two equivalent IPC paths to open a target workspace or group by UUID:

1. **`ppp` CLI** (checked at `/opt/homebrew/bin/ppp`, `/usr/local/bin/ppp`, `/Applications/Preview++.app/Contents/MacOS/ppp`, and `~/Applications/Preview++.app/Contents/MacOS/ppp`):
   - Open workspace: `ppp --workspace-id <UUID> [--new-window]`
   - Open group: `ppp --group-id <UUID> [--new-window]`
   - Under the hood, `ppp` enqueues a JSON command into `~/Library/Application Support/PreviewPlusPlus/cli-queue/`, posts `DistributedNotificationCenter` notification `com.previewplusplus.cli.command`, and launches or activates `Preview++.app`.
2. **`previewplusplus://` URL scheme fallback** (handled by `PreviewAppDelegate.application(_:open:)` and `AppCoordinator.handleDeepLinkURL`):
   - `previewplusplus://open-workspace?id=<UUID>&newWindow=1`
   - `previewplusplus://open-group?id=<UUID>&newWindow=1`
   - Works even if `ppp` is not on `PATH` inside sandboxed launcher processes.

Default open behavior (`defaultOpenMode` preference) determines whether `⏎` switches an active Preview++ window (`switch`) or spawns a separate window (`newWindow`), while `⌘⏎` always passes `--new-window` / `newWindow=1`.

---

## 4. Compatibility & Constraints

- **No external runtime dependencies**: Keep runtime imports strictly to `@raycast/api`, `react`, and Node built-ins (`child_process`, `fs`, `os`, `path`), so Tinycast's bundled runtime can run commands without `node_modules`.
- **Verify Tinycast runtime symbols**: Before using newly added `@raycast/api` components/icons in `tinycast-dist/`, confirm they exist in `/Applications/Tinycast.app/Contents/Resources/RaycastRuntime.generated.js` (e.g., avoid unverified `Icon.*` or `Color.*` enum keys).
- **SQLite quoting safety**: Never interpolate untrusted user input directly into SQLite queries; strip non-hex/hyphen characters on UUIDs (`replace(/[^A-Fa-f0-9-]/g, "")`).
- **Do not assume Node is installed**: Check `which node npm` before attempting `npm run build` or `ray lint`. Always validate `tinycast-dist/*.js` syntax with Apple JavaScriptCore (`/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc`) and test against SQLite before shipping.
