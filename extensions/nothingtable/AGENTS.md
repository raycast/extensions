# raycast

The Raycast extension for NothingTable (owner's request, 2026-12-07). Read the workspace `AGENTS.md` first.

- What it does and how: `README.md`. It reads the app's `connections.json` read-only and opens connections through `nothingtable://connect?id=…[&window=new]` (app 0.1.26+, `app/src-tauri/src/events.rs`).
- Modeled on the TablePlus Raycast extension's features (search list, menu bar, AI tools), written fresh. A sparse copy of it is in the workspace's `docs/raycast-reference/` for reference, outside every repo.
- Icons: `assets/icon.png` is the app icon; `assets/mark.png` the slashed zero, tinted in the menu bar. Connection icons are the engine mark on the connection's color (`src/lib/plate.ts`), with colors copied from `design/tokens.css`; update them if the connection colors change.
- npm, not pnpm: the one exception in the workspace (owner, 2026-12-07, for the Raycast Store). `ray lint`/`ray publish` refuse a `pnpm-lock.yaml` and require `package-lock.json`, and the Store's CI runs npm. Use `npm install` / `npm run …` here only.
- Raycast Store (owner, 2026-12-07: publish it): `npm run publish` (`ray publish`) forks `raycast/extensions` under the owner's GitHub account (GitHub device login) and opens a pull request; the code there is public, MIT. `author` is the owner's Raycast username `alisen` (`ray lint` checks it against Raycast). Screenshots: 3 to 6, 2000×1250 PNG in `metadata/`, taken with Raycast's Window Capture ("Save to Metadata") over invented connections, never the owner's real ones: point the Connections File preference at the workspace's `docs/raycast-demo/connections.json` while capturing. Later versions: change the code, add a CHANGELOG entry (`## [Title] - {PR_MERGE_DATE}`), run `npm run publish` again.
