# Preview++ for Raycast & Tinycast

Obsidian-inspired extension for [Tinycast](https://tinycast.app) and [Raycast](https://www.raycast.com) to search and open your **Preview++** workspaces, workspace groups (`Workspace >> Group`), and independent groups directly from your launcher.

> [!NOTE]
> **Compatibility & Testing Status:** This extension has been **tested on Tinycast** and **has not been tested on Raycast** yet. Standard `@raycast/api` TypeScript sources are provided in `src/`, though Raycast runtime behavior has not been verified. Publishing and full tested support for Raycast coming soon.

## Commands

| Command | Description |
| --- | --- |
| **Open Workspace or Group** | Unified searchable launcher across all Workspaces, Workspace Groups, and Independent Groups, with a type filter dropdown and drill-down (`⏎` / `Action.Push`) into a workspace's groups and saved open tabs. |
| **Open Workspace** | Browse and open saved Preview++ workspaces (`⏎` opens workspace, `⌘⏎` opens in a new window, `⌘⇧C` copies folder path, `⌘R` refreshes). |
| **Open Group** | Browse Workspace Groups (`Workspace >> Group`) and Independent Groups, with a scope filter dropdown (`All`, `Workspace Groups`, `Independent Groups`) and quick **Open Parent Workspace** (`⌘O`). |

## Requirements

- **macOS**
- **[Preview++](https://github.com/CptChangotra/PreviewPlusPlus)** (`>= 0.2.1` or built from latest `main`) with `previewplusplus://` URL scheme and `ppp --workspace-id` / `--group-id` CLI support.
- Reads local Preview++ state from:
  `~/Library/Application Support/PreviewPlusPlus/preview_plusplus.sqlite`

---

## Install on Tinycast (Tested, Zero-Dependency)

Tinycast can run this extension with **no Node.js or npm installation required** using the prebuilt CommonJS bundles.

### Option 1: Install Script (Recommended)

```zsh
cd /path/to/raycast-previewplusplus
./scripts/install-tinycast.sh
```

This builds the command bundles and installs `package.json`, `assets/`, and `tinycast-dist/*.js` into:

```text
~/Library/Application Support/com.abueammar.tinycast/extensions/previewplusplus
```

Restart or reload Tinycast to pick up **Preview++**.

### Option 2: Tinycast UI ("Install from Folder")

If you prefer installing via Tinycast's **Settings → Extensions → + → Install from Folder**:

1. Generate the local build bundles (this writes `open-workspace-or-group.js`, `open-workspace.js`, and `open-group.js` into `tinycast-dist/`, `dist/`, and the repository root):

   ```zsh
   python3 scripts/build-tinycast.py
   ```

2. In Tinycast, choose **Install from Folder** and select either:
   - the repository root folder (`raycast-previewplusplus/`), **or**
   - the self-contained `dist/` folder (`raycast-previewplusplus/dist/`).

> Why run `build-tinycast.py` first? Tinycast's folder importer looks for `package.json` and `<command>.js` directly inside the folder you select (`dist/` and root `open-*.js` are gitignored build outputs).

---

## Install / Develop on Raycast (Untested)

> [!IMPORTANT]
> The Raycast path below follows the standard Raycast extension structure (`src/` + `@raycast/api`), but **has not been tested in Raycast**.

### Prerequisites

- [Raycast](https://www.raycast.com) for macOS
- [Node.js](https://nodejs.org) & `npm`

### Steps

1. From the repository folder, install dependencies:

   ```zsh
   cd /path/to/raycast-previewplusplus
   npm install
   ```

2. Start Raycast development mode (this imports the extension into Raycast):

   ```zsh
   npm run dev
   ```

   You can stop `npm run dev` once Raycast has imported and built the extension, or keep it running while developing.

3. Optional scripts for building and linting:

   ```zsh
   npm run build   # runs: ray build -e dist
   npm run lint    # runs: ray lint
   ```

---

## Preferences

- **Default Open Behavior**: Choose whether pressing `⏎` switches the active Preview++ window (**Switch Active Window**, default) or opens a new window (**Always Open New Window**). Pressing `⌘⏎` always opens in a new window.

## How It Works

1. **Database reads**: Queries `preview_plusplus.sqlite` read-only via `/usr/bin/sqlite3 -readonly -json` with a short lock timeout, automatically falling back to a temporary snapshot copy if Preview++ holds an exclusive lock (`SQLITE_BUSY`).
2. **Launching targets**: Invokes the `ppp` CLI (`--workspace-id` / `--group-id`) when available, falling back to `previewplusplus://open-workspace?...` / `previewplusplus://open-group?...` deep links.
