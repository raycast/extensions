# Project Launcher

English | [简体中文](README.zh-CN.md)

One search bar for every project on your machine. Project Launcher merges the recently opened projects of **VS Code**, **Cursor**, **Windsurf**, **VSCodium** and **Winc** with the folders you choose to index, ranks them by frecency, and opens them wherever you want.

## Features

- **One unified list.** The same folder opened in three editors shows up once, with all three sources as badges — each badge is the editor's own logo, bundled in `assets/` so it does not depend on the editor being installed.
- **Single files count.** A script, notebook or note sitting loose in an indexed directory is a project too — it opens in the editor like any folder. Hidden files are skipped.
- **Remote workspaces included.** SSH, WSL and dev-container projects are listed next to local ones and reopened through the editor's URL scheme.
- **Only what you enable.** Every editor has its own checkbox in the extension preferences; directory scanning runs whenever at least one directory is configured. Disabled sources are never read.
- **Frecency ranking.** Recent openings and frequent openings both count, the same way Quick Open Project ranks folders.
- **Fuzzy search over names and paths.** `winc` finds `~/dev/winc-vscode-project`; `dev/winc` finds it too, with a lower score.
- **Pinned projects** always on top, in a separate section.
- **Editor, alternate editor, terminal, Finder/File Explorer** — plus _Open With_, copy path and copy name.
- **Deleted projects are reported**, not silently failing: opening a folder that no longer exists shows a toast instead of doing nothing.
- **Removable history.** A project can be dropped from a specific editor's recent list, for real: the entry is deleted from that editor's own storage, not hidden here. Scanned folders have no such action, because nothing was recorded for them.

## Data sources

| Source   | Read from                                                               |
| -------- | ----------------------------------------------------------------------- |
| VS Code  | `~/Library/Application Support/Code/User/globalStorage`                 |
| Cursor   | `~/Library/Application Support/Cursor/User/globalStorage`               |
| Windsurf | `~/Library/Application Support/Windsurf/User/globalStorage`             |
| VSCodium | `~/Library/Application Support/VSCodium/User/globalStorage`             |
| Winc     | `~/Library/Application Support/winc/state.json` (`recent` array)        |
| Scan     | Direct children of the directories you configure: folders **and** files |

On Windows the same paths live under `%APPDATA%\<editor>\User\globalStorage`. A build that shares state between installations keeps the recent list in `~/.<build>-shared/sharedStorage/state.vscdb` instead; that location is checked first.

Raycast itself ships for macOS and Windows only, which is what `platforms` declares. The Windows build reads the state database through `node:sqlite`; the `sqlite3` CLI is a macOS-only fallback and is never used there.

### How the recent list is actually read

The VS Code family stores the same information in three different places, depending on the build:

1. **`globalStorage/state.vscdb`** — table `ItemTable`, keys `recently.opened` (current builds) or `history.recentlyOpenedPathsList` (older builds). Entries are ordered, most recent first. Read through `node:sqlite`, falling back to Raycast's shared `executeSQL` helper, which reads with the `sqlite3` CLI on macOS.
2. **`~/<sharedDataFolder>/sharedStorage/state.vscdb`** — builds that enabled shared data (`product.json` → `sharedDataFolderName`; VS Code uses `.vscode-shared`) keep the list here and leave the `globalStorage` copy stale. Checked **first**, same `ItemTable` layout. The folder name is derived from `storageFolder`, so a new fork needs no configuration.
3. **`globalStorage/storage.json`** — used when no database has the key (this is what VS Code 1.9x does). The list is implied by `profileAssociations.workspaces` (appended in opening order, so the last key is the most recent) and by `backupWorkspaces` (windows that are currently open).

Only the first two can be **written back**: an entry derived from `storage.json` is rebuilt by the editor from its profile, so removal reports it as unsupported and leaves the file alone.

`file://` URIs are converted to absolute paths. `vscode-remote://` URIs become remote projects: the authority is decoded (`ssh-remote+7b2268…` hex payloads turn into `ssh://user@host`) and the entry is reopened through `<scheme>://vscode-remote/<authority>/<path>`, where `<scheme>` is the URL scheme of the editor you open it with, falling back to the editor it was discovered in.

Sources only expose **ordering**, not timestamps. That is why the list is ranked with a rank-based recency bonus, while the real timestamps come from your own usage history: every project you open through Project Launcher is recorded locally.

## Ranking

Pinned projects come first, then the project you opened last (for one week, while browsing with an empty search), then search matches ordered by:

```
score = match quality + 0.35 × (frecency + 120 / (1 + rank / 3))
```

`frecency` sums the weight of every recorded opening — 100 within the hour, 50 within a day, 25 within a week, 12 within a month, 3 within a year, 1 older — plus a small bonus for the total number of openings. The `rank / 3` term is the editor's own recency order converted into a bonus. Match quality dominates during a search: a project you use every day still needs to match the query to appear, while two equally good matches are separated by how recently and how often you opened them.

## Shortcuts

| Action                            | Shortcut |
| --------------------------------- | -------- |
| Open in editor                    | `⌘ E`    |
| Open in alternate editor          | `⌘ ⇧ E`  |
| Open in terminal                  | `⌘ T`    |
| Open in editor and terminal       | `⌘ ⇧ O`  |
| Show in Finder / File Explorer    | `⌘ F`    |
| Open With…                        | `⌘ O`    |
| Copy path                         | `⌘ ⇧ C`  |
| Copy name                         | `⌘ ⇧ .`  |
| Copy remote URI (remote projects) | `⌘ ⇧ U`  |
| Pin / unpin                       | `⌘ ⇧ P`  |
| Refresh                           | `⌘ R`    |
| Remove from Recent Projects…      | `⌘ ⌫`    |

The shortcuts follow Quick Open Project, so muscle memory carries over. On Windows each one uses `Ctrl` where the table shows `⌘` (`⌘ ⇧ C` → `Ctrl + Shift + C`).

_Remove from Recent Projects…_ opens a submenu rather than acting directly: one row per source that can write its history (VS Code, Cursor, Windsurf, VSCodium, Winc), then _All Editors_ in its own section. The submenu title already says what happens, so rows carry the editor name alone. Pick a source with ↑↓ — or type to filter — and press ↵; a destructive confirmation then asks once more before the history is edited. _All Editors_ asks once and then edits every list in turn, and stays available even when a single editor holds the project.

## Preferences

- **Data sources**: VS Code, Cursor, Windsurf, VSCodium, Winc — one checkbox each. The first four read their `state.vscdb` / `storage.json` history (or the shared data copy, see below); Winc reads `recent` from `~/Library/Application Support/winc/state.json` (`%APPDATA%\winc\state.json` on Windows).
- **Directories to scan**: comma separated, `~` is expanded. Scanning is always on; it takes part in discovery as soon as this field is filled. A directory is indexed one level deep, folders and loose files alike; folders containing `.git`, `package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml` and friends are tagged with their stack. At most 500 entries per directory are indexed — a directory that goes over is named in a warning, because entries left out of the index cannot be reached by search either. For a single file, the terminal and _Open in editor + terminal_ actions work in the containing folder.
- **Default editor** (`⌘E`), **Alternate editor** (`⌘⇧E`), **Terminal** (`⌘T`): any application. Picking `Visual Studio Code`, `Cursor`, … decides what "Open in editor" launches, independently of where the project was discovered.

## Limitations

- Remote workspaces have no local directory, so terminal, Finder and _Open With_ are hidden for them; they are reopened in the editor instead.
- _Remove from &lt;editor&gt;_ edits that editor's own history. The editor only reads it at startup, so its window list shows the change after a restart. Winc writes its whole `state.json` whenever it likes, so _Remove from Winc_ is refused while Winc is running: quit the app and try again. With it closed, the removal re-reads the file and swaps its copy in only when the file still holds exactly the bytes it started from — retrying up to three times when it does not — so no state Winc wrote is dropped.
- Projects that exist only in `storage.json` (`profileAssociations`) cannot be removed: the profile map belongs to the editor, and the action reports it instead of editing it.
- Projects are de-duplicated by path, so two different checkouts of the same repository stay two entries.

## Acknowledgements

Built on two existing Raycast extensions, both MIT licensed:

- **[Quick Open Project](https://github.com/raycast/extensions/tree/main/extensions/quick-open-project)** by [Nathan Witmer](https://github.com/zerowidth) — the action set, its keyboard shortcuts, and frecency ranking.
- **[Visual Studio Code](https://github.com/raycast/extensions/tree/main/extensions/visual-studio-code-recent-projects)** by [Thomas Paul Mann](https://github.com/thomaspaulmann) — the `state.vscdb` / `storage.json` history reader and the `INSERT OR REPLACE` + transaction write-back, ported in `src/lib/recent-entries.ts`.
