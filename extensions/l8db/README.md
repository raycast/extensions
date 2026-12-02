# l8db for Raycast

Search the connections saved in [l8db](https://github.com/Leon-Achteresch/l8db), a desktop database client, and open them in the app.

| Command | What it does |
| --- | --- |
| Open Connection | Lists saved connections. `↵` opens one in l8db, `⌘T` tests it, `⌥⌘C` copies the name, `⇧⌘C` the address, `⌘R` reloads the list. Recently opened connections move to the top. |
| New Query | Opens a new query tab in the running app. |
| New Window | Opens another l8db window. |
| Manage Connections | Opens the connection manager. |

## Requirements

l8db has to be installed. The extension talks to the l8db binary and stores nothing itself: the list comes from `l8db conn list -o json`, opening uses `l8db open <id>`. Passwords never reach the extension.

On macOS it looks for `/Applications/l8db.app`, `~/Applications/l8db.app` and `/usr/local/bin/l8db`, on Windows for `%LOCALAPPDATA%\l8db\l8db.exe` and `%ProgramFiles%\l8db\l8db.exe`. Any other location goes into the **l8db Binary** preference; a path set there is used as is, without a fallback.

On Windows the shortcuts use `Ctrl` instead of `⌘`.

## Development

The source lives in the `raycast` folder of the l8db repository. `bun install && bun run build` puts the extension into Raycast, `bun run dev` does the same with hot reloading, `bun run lint` runs the Raycast checks. On Windows install with `npm install` instead: `ray` cannot start the launchers Bun writes there. Tests run from the repository root: `bun test tests/raycast-extension.test.ts tests/raycast-commands.test.ts tests/perf-raycast-extension.test.ts`.

The Raycast Store builds with npm, so the copy submitted to `raycast/extensions` carries a `package-lock.json` instead of `bun.lock`.
