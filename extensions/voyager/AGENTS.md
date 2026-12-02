# Raycast Extension Agent Guidance

## Scope and ownership

- This directory is the Voyager Raycast extension, published to the Raycast Store as open source. External users and maintainers read this code: keep every comment, test description, identifier, and user-facing string in English. This overrides the repository-wide Korean-comment rule inside `apps/raycast`.
- The extension talks to the running Voyager app through the app-owned plugin request bridge (Unix domain socket). The wire contract is owned by `docs/canonical/ENGINEERING/app/architecture/routing/plugin_request_bridge.md`; never change request/response shapes here without updating that document and the Swift side (`apps/macos/Voyager/Voyager/Lib/PluginRequestBridge/`) in the same task.
- The extension handles file previews and user-selected copy, move, and Trash actions with Raycast's macOS permissions. Validate the observed selection before changing files, preserve existing destinations, and report success after confirming the result. The bridge provides Voyager lists and opens pinned tabs. File and folder opening in Voyager uses app links.

## Structure and conventions

- Commands live in `src/*.tsx`; shared pages, components, and the bridge client live under `src/lib/` with the `$lib/*` path alias. Follow the existing `pages/`, `components/`, `voyager/` split.
- The bridge layer (`src/lib/voyager/`) keeps all socket, framing, connect-lifetime, and compatibility logic; pages never open sockets directly.
- List ordering is a product contract: entries and pinned tabs render in the same order as Voyager. Do not add sort controls or reorder sections client-side.
- Tests run with the Node built-in runner (`node --test`, no test framework dependency). Keep fixtures shape-realistic — envelope-level tests caught real integration bugs that per-function fixtures hid.
- Do not add npm dependencies without an explicit decision; the dependency set stays minimal for Store review.

## Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (or `mise run raycast-dev` for the develop loop).
- Manual verification uses a Dev build of the app (`mise run macos-launch`) and the extension in development mode (`mise run raycast-dev`). Only one Dev-family Voyager build should run at a time; they share a bundle id and URL scheme, and LaunchServices routing becomes nondeterministic otherwise.
- To point the development extension at another installed Voyager (for example the released app when capturing Store screenshots), write `prod` or `proddebug` to `voyager-channel` in the extension support folder (`environment.supportPath`, usually `~/Library/Application Support/com.raycast.macos/extensions/voyager/`) and reopen the command. Delete the file to return to Voyager Dev. Store builds ignore it.
