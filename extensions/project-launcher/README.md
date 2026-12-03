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

1. **`globalStorage/state.vscdb`** — table `ItemTable`, keys `recently.opened` (current builds) or `history.recentlyOpenedPathsList` (older builds). Entries are ordered, most recent first. Read through `node:sqlite`, with a `sqlite3` CLI fallback.
2. **`~/<sharedDataFolder>/sharedStorage/state.vscdb`** — builds that enabled shared data (`product.json` → `sharedDataFolderName`; VS Code uses `.vscode-shared`) keep the list here and leave the `globalStorage` copy stale. Checked **first**, same `ItemTable` layout. The folder name is derived from `storageFolder`, so a new fork needs no configuration.
3. **`globalStorage/storage.json`** — used when no database has the key (this is what VS Code 1.9x does). The list is implied by `profileAssociations.workspaces` (appended in opening order, so the last key is the most recent) and by `backupWorkspaces` (windows that are currently open).

Only the first two can be **written back**: an entry derived from `storage.json` is rebuilt by the editor from its profile, so removal reports it as unsupported and leaves the file alone.

`file://` URIs are converted to absolute paths. `vscode-remote://` URIs become remote projects: the authority is decoded (`ssh-remote+7b2268…` hex payloads turn into `ssh://user@host`) and the entry is reopened through `<scheme>://vscode-remote/<authority>/<path>`, where `<scheme>` is the URL scheme of the editor you open it with, falling back to the editor it was discovered in.

Sources only expose **ordering**, not timestamps. That is why the list is ranked with a rank-based recency bonus, while the real timestamps come from your own usage history: every project you open through Project Launcher is recorded locally.

## Ranking

```
score = frecency(own openings) + 120 / (1 + rank / 3)
```

`frecency` sums the weight of every recorded opening — 100 within the hour, 70 within a day, 50 within a week, 30 within a month, 10 within a year — plus a small bonus for the total number of openings. During a search, the match score dominates and frecency acts as a tie-breaker, so a well-matching project you use every day still beats an equally matching project you never open.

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

The shortcuts follow Quick Open Project, so muscle memory carries over. On Windows each one uses `Ctrl` where the table shows `⌘` (`⌘ ⇧ C` → `Ctrl + Shift + C`).

_Remove from &lt;editor&gt;_ has no fixed entry in this table: it is generated once per source that can write its history. It borrows `Keyboard.Shortcut.Common.Remove` only when exactly one source on the selected project is removable — with two or more the action panel shows one item per editor and no shortcut, so there is no ambiguity about which history gets edited.

## Preferences

- **Data sources**: VS Code, Cursor, Windsurf, VSCodium, Winc — one checkbox each. The first four read their `state.vscdb` / `storage.json` history (or the shared data copy, see below); Winc reads `recent` from `~/Library/Application Support/winc/state.json` (`%APPDATA%\winc\state.json` on Windows).
- **Directories to scan**: comma separated, `~` is expanded. Scanning is always on; it takes part in discovery as soon as this field is filled. A directory is indexed one level deep, folders and loose files alike; folders containing `.git`, `package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml` and friends are tagged with their stack. For a single file, the terminal and _Open in editor + terminal_ actions work in the containing folder.
- **Default editor** (`⌘E`), **Alternate editor** (`⌘⇧E`), **Terminal** (`⌘T`): any application. Picking `Visual Studio Code`, `Cursor`, … decides what "Open in editor" launches, independently of where the project was discovered.

## Project layout

```
src/
├── project-launcher.tsx     # the command: list, sections, action panel
├── core/
│   ├── project.ts           # unified Project model, path identity
│   ├── discovery.ts         # runs every enabled source in parallel
│   ├── deduplication.ts     # merges projects sharing a path
│   ├── ranking.ts           # frecency, fuzzy scoring, ordering
│   └── usage.ts             # local opening history + pins
├── sources/
│   ├── index.ts             # the registry — SOURCES decides what exists
│   ├── types.ts             # the SourceDefinition contract
│   ├── vscode-family.ts     # history → projects, shared by the VS Code forks
│   ├── vscode.ts
│   ├── cursor.ts
│   ├── windsurf.ts
│   ├── vscodium.ts
│   ├── winc.ts              # state.json reader/writer (not a VS Code fork)
│   └── filesystem.ts        # directory scanning + stack detection
├── actions/
│   ├── open-editor.ts
│   ├── open-terminal.ts
│   └── reveal-finder.ts
└── lib/
    ├── editor-paths.ts      # globalStorage + shared data locations, URI schemes
    ├── recent-entries.ts    # recent list readers and writers
    ├── scan-directories.ts  # parsing of the "Directories to Scan" field
    └── preferences.ts       # typed access to the preferences
```

### Adding a source

A source carries its own identity, badge, preference key and loader, so adding  
an editor is **one new file, one line in `SOURCES`, and one checkbox** — plus a  
badge icon in `assets/`. Everything else — `SourceId`, badge order, labels,  
colours, icons, preference wiring — is derived from the `SOURCES` array in  
`sources/index.ts`.

Removal is part of the same contract but **optional**: write it inside the same  
source file (no extra file, no registry entry), or leave it out and the editor  
simply has no _Remove from …_ action.

#### 1. Write the source file

**VS Code and its forks** share one history format, so they only declare their  
identity. Copy `sources/cursor.ts` and change the values:

```ts
import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const traeSource = vscodeFamilySource({
  id: "trae", // stable and lowercase; becomes part of SourceId
  label: "Trae", // badge label, reused as app.name by the factory
  icon: "trae.png", // bundled as assets/trae.png
  color: Color.Orange, // badge colour when no icon is available
  preferenceKey: "sourceTrae", // must equal the checkbox name in package.json
  storageFolder: "Trae", // folder under Application Support
  bundleId: "com.trae.app", // maps the ⌘E target back to this build
  urlScheme: "trae", // reopens remote workspaces in the right build
});
```

Removal comes for free here: the factory deletes from the same `storageFolder`,
and from its shared data directory when one exists. Nothing else to write.

Read these off the machine instead of guessing:

| Field           | Where it comes from                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| `storageFolder` | `ls ~/Library/Application\ Support` — it is the build's `product.nameShort`: `Code`, `Cursor`, `VSCodium` |
| `bundleId`      | `plutil -p /Applications/Trae.app/Contents/Info.plist \| grep CFBundleIdentifier`                         |
| `urlScheme`     | same plist, key `CFBundleURLSchemes`                                                                      |
| `icon`          | see [Icons](#icons)                                                                                       |

**Editors with their own storage format** (Zed's SQLite database, JetBrains'  
XML, Sublime's session file) implement `SourceDefinition` directly and parse  
inside `load()`. `sources/winc.ts` is the full reference — the shape is:

```ts
export const zedSource: SourceDefinition<"zed"> = {
  id: "zed",
  label: "Zed",
  icon: "zed.png",
  color: Color.Blue,
  preferenceKey: "sourceZed",
  app: { name: "Zed", bundleId: "dev.zed.Zed", urlScheme: "zed" },
  async load() {
    const entries = await readZedDatabase(); // your parser
    return {
      projects: entries.map((entry, rank) => createProject({ path: entry.path, source: "zed", rank })),
    };
  },
};
```

`load()` returns `{ projects, warnings? }`. Build every project through  
`createProject()` — it resolves the path, derives the name and `kind`, and  
computes the de-duplication id. Do not assemble a `Project` by hand.

#### 1b. Removal (optional)

`remove?(project): Promise<RemoveOutcome>` is optional, and leaving it out is
meaningful: a source without it never gets a _Remove from …_ action. That is how
the scan source stays read-only — it has no history to delete.

A source with its own format returns one of three outcomes instead of throwing
(`Project` comes from `core/project`, `RemoveOutcome` from `sources/types`):

```ts
async remove(project: Project): Promise<RemoveOutcome> {
  const state = await readState(); // re-read: never act on a cached list
  const remaining = state.recent.filter((entry) => projectId(entry) !== project.id);

  if (remaining.length === state.recent.length) {
    return "not-found"; // already gone, nothing written
  }

  await writeState({ ...state, recent: remaining });
  return "removed";
}
```

| Outcome       | Meaning                                                                  |
| ------------- | ------------------------------------------------------------------------ |
| `removed`     | The entry was deleted; the list is refreshed and the row disappears.     |
| `not-found`   | The source no longer lists the project; nothing changed.                 |
| `unsupported` | The storage cannot be written (derived or read-only): message, no write. |

Three rules, each of them load-bearing:

- **Re-read before writing.** The editor owns the file, and the copy `load()`
  saw may be minutes old. Locate the entry on disk, then write.
- **Write only your own key.** `state.json` is the editor's entire state: read
  the object, replace `recent`, write it back — never
  `JSON.stringify({ recent })`, which would erase every other setting. Same idea
  in `state.vscdb`: replace `entries` inside the existing JSON value.
- **Match the stored URI, not a rebuilt path.** Paths are lossy (`/tmp` vs
  `/private/tmp`, symlinks, case). `RecentEntry.storedUri` exists so removal can
  point at the exact row the editor wrote.

A removal that cannot be completed must throw — the command turns it into a
failure toast — while "nothing to remove" is a return value, not an error.

#### 2. Register it

```ts
// src/sources/index.ts
import { traeSource } from "./trae";

export const SOURCES = [
  vscodeSource,
  cursorSource,
  windsurfSource,
  vscodiumSource,
  wincSource,
  traeSource,
  filesystemSource,
] as const;
```

Position in this array is **badge precedence**: a folder opened in three  
editors shows its badges in this order. It is not recency — sources report  
order, never timestamps.

#### 3. Declare the checkbox

```json
{
  "name": "sourceTrae",
  "type": "checkbox",
  "label": "Trae Recent Projects",
  "required": false,
  "default": false,
  "description": "Read the recently opened projects of Trae."
}
```

`name` must be **exactly** the `preferenceKey`. `enabledSources()` tests  
`preferences[key] === true`, so a missing or misspelled name leaves the source  
permanently off — silently, with nothing in the logs. If a source should always  
run, omit `preferenceKey` from the definition instead of declaring a checkbox.

#### Icons

Drop a 512×512 PNG into `assets/` and reference it by bare file name; Raycast  
resolves it against `assets/`, exactly like the manifest `icon`.

- Badge slots are ~16 pt. **Crop the transparent padding first**: pull the app  
  icon out of its `.icns` (`iconutil -c iconset`), keep the 1024 frame,  
  `magick … -trim +repage`, then scale it to fill a 512 canvas. Apple's icons  
  ship with ~20 % padding and will render smaller than their neighbours.
- Prefer a vector source rendered with `rsvg-convert` over an upscaled favicon;  
  a 48 px favicon scaled to 128 is what makes a badge look blurry.
- No brand asset? Omit `icon` — the badge falls back to a coloured tag with the  
  label.

## Limitations

- Remote workspaces have no local directory, so terminal, Finder and _Open With_ are hidden for them; they are reopened in the editor instead.
- _Remove from &lt;editor&gt;_ edits that editor's own history. The editor only reads it at startup, so its window list shows the change after a restart. Winc rewrites `state.json` on exit, which can undo a removal made while it is running.
- Projects that exist only in `storage.json` (`profileAssociations`) cannot be removed: the profile map belongs to the editor, and the action reports it instead of editing it.
- Projects are de-duplicated by path, so two different checkouts of the same repository stay two entries.

## Development

```bash
npm install
npm run dev        # ray develop
npm run build      # ray build -e dist
npm run lint       # ray lint --relaxed (local development)
npm run typecheck  # tsc --noEmit
```

## Acknowledgements

Built on two existing Raycast extensions, both MIT licensed:

- **[Quick Open Project](https://github.com/raycast/extensions/tree/main/extensions/quick-open-project)** by [Nathan Witmer](https://github.com/zerowidth) — the action set, its keyboard shortcuts, and frecency ranking.
- **[Visual Studio Code](https://github.com/raycast/extensions/tree/main/extensions/visual-studio-code-recent-projects)** by [Thomas Paul Mann](https://github.com/thomaspaulmann) — the `state.vscdb` / `storage.json` history reader and the `INSERT OR REPLACE` + transaction write-back, ported in `src/lib/recent-entries.ts`.
