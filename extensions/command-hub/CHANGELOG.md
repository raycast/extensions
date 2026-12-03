# Changelog

## [Store submission preparation] - {PR_MERGE_DATE}

### Release-candidate hardening

- Added stale-write conflict detection and in-process write serialisation for shared Open/Manage configuration.
- Clarified that configuration import means pasted JSON or clipboard JSON; no file picker is provided.
- Added explicit product version `0.3.0`; configuration schema remains independently versioned as `2`.

Known limitation: Raycast `LocalStorage` has no atomic compare-and-swap API, so independent Raycast processes can still race at the final storage write. Detected stale writes fail visibly instead of silently overwriting the newer snapshot.

## [v2.1] — 2026-12-03

Bugfix iteration on the v2 Command Hub. Fixes the five confirmed v2.1 regressions (broken Manage Import/Export, non-shared config, fallback extension icons, empty section icons, flat Manage item list), adds the Favorites virtual section under All Sections, hides empty sections from the main view, and adds regression tests. No rewrite, no new features.

### Fixed

- **P0 — Manage Command Hub Import/Export did nothing.** The Management rows (Favorites, Import/Export, Diagnostics, Add Items from Catalog) had no `ActionPanel`, so clicking them did nothing; "Add Items from Catalog" pushed an empty `<List />`. Management rows now push their dedicated views (`FavoritesList`, `Diagnostics`, `BrowseCatalog` with real add/star/open/reveal handlers). The Import/Export row has its own actions (Import from JSON…, Import from Clipboard, Export to Clipboard, Refresh Catalog, Reset to Defaults…), matching the main command. The old flat "Items" section and unused launch/reveal helpers were removed — selecting a section in Manage now pushes the new per-section `SectionItems` view (edit, move, reorder, delete, launch, reveal, copy link, star).
- **P0 — Shared config between Open and Manage commands.** Both entry points read and write the single `command-hub.config` storage key; `useConfig` loads once on mount and seeds once (`seededRef`); `replaceConfig`/`resetToDefaults` save and set in one place. There is no path where stale state from the other command overwrites live config.
- **P1 — Extension icons all fell back to `CommandSymbol`.** Root cause (verified on disk): installed extension icons live at `<uuid>/assets/*.png` while manifests reference bare `"icon.png"`, so `resolveManifestIcon` only tried `<uuid>/icon.png` and returned `undefined` for every command (17 affected). `resolveManifestIcon` now tries `<uuid>/<icon>` then `<uuid>/assets/<icon>`, honors per-command `icon` with a manifest-level fallback, and rejects paths that escape the extension directory (`../outside.png` no longer resolves to a sibling folder). Rendering now uses `{ source: iconPath }` (image) for PNG command icons instead of `{ fileIcon: iconPath }` (system file icon); `fileIcon` is kept for `.app` bundles.
- **P1 — Section icons rendered as empty dashed squares.** A local `sectionIcon` in `open-command-hub.tsx` returned the invalid string `"icon:app"` and was used in the dropdown and move submenus. It was deleted; both call sites now import the existing mapping + folder fallback from `src/ui/icons.ts` (the same resolver `manage-sections.tsx` already used correctly). Unknown or empty keys fall back to `Icon.Folder`.
- **P1 — Favorites was not a virtual section under All Sections.** With "All Sections" (or the Favorites filter) selected, Favorites is now rendered as the first `List.Section` before non-empty curated sections; `visibleItemCount` includes favorites; starring never removes the item from its natural section.
- **P1 — Manage main view showed a flat item list.** Replaced by per-section rows with item counters; the section row pushes `SectionItems`.
- **P2 — Empty sections were shown in Open All Sections.** `nonEmptySections` (pure filter in `domain/order.ts`) hides sections without items only when "All Sections" is selected; they remain in the configuration, the section filter dropdown, and the Manage view. Never auto-deleted. The Open Command Hub section filter dropdown now also hides empty sections (`dropdownSections` in `domain/order.ts`), so Cmd+P only offers sections that contain items; Manage Command Hub still lists and can manage empty sections.
- **P1 — Enter on the Manage Import / Export row launched JSON import.** The row's first ActionPanel action was "Import from JSON…", so pressing Enter immediately opened the JSON form. The row now opens a dedicated `ImportExportView` listing all operations (Import from JSON…, Import from Clipboard, Export to Clipboard, Refresh Catalog, Reset to Defaults…); Enter on the row opens the list, and each operation is run only when selected. The row keeps its ActionPanel (and the root "Import / Export" submenu is unchanged), so all operations stay keyboard-reachable as before.

### Added

- `src/ui/favorites-list.tsx` — dedicated Favorites view (star/unstar, add-to-section submenu, launch, reveal, copy launch link, empty state).
- `src/ui/section-items.tsx` — per-section item management view (Edit via `ItemForm`, Move to Section submenu, Move up/down, Delete with confirmation, Open, Show in Finder, Copy Launch Link).
- `tests/icons.test.ts` — section icon vocabulary mapping + folder fallback; item icon resolution returns `{ source }` (never `{ fileIcon }`) for extension PNGs, `{ fileIcon }` for application bundles, and catalog-entry icon shapes.
- `tests/favorites.test.ts` — stable favorite references dedupe, catalog resolution when the item is absent from `config.items`, `referencedTargetKeys`, default seeding emits only reference-shaped favorites.
- `tests/extensions.test.ts` — `assets/` subdir icon resolution, command-level icon preference with manifest fallback, escaped-path rejection.
- `tests/import-export.test.ts` — the Manage Import / Export view lists exactly five distinct operations in order (JSON import is a selectable row, never auto-launched; only Reset to Defaults is destructive, every row explains itself).
- `tests/order.test.ts` — `dropdownSections` excludes every empty section from the Open Command Hub filter dropdown and preserves the order of populated sections; `nonEmptySections` unchanged.
- `tests/stubs/raycast-api.ts` + `vitest.config.ts` alias — allows UI modules that import `@raycast/api` constants to be unit tested.

### Changed

- `src/discovery/extensions.ts` — `resolveManifestIcon` assets/ fallback, command-level icon resolution, parent-segment (`..`) rejection.
- `src/ui/icons.ts` — command and catalog-command icons render as `{ source: iconPath }`; section icon resolution is the single `sectionIcon` mapping + fallback.
- `src/open-command-hub.tsx` — imports `sectionIcon` from `./ui/icons` (local invalid version removed), renders the virtual Favorites section first, hides empty sections under "all", `visibleItemCount` includes favorites.
- `src/ui/manage-command-hub.tsx` — clickable Management rows, per-section `SectionItems` pushes, removed flat Items section.
- `src/domain/order.ts` — exported `nonEmptySections`.

### Tests

- 93 tests pass (13 files). `npm run verify` is green: manifest/icons/skills validation → ESLint → Prettier → tsc → 93 tests → `ray build` of both entry points.

### Manual verification (not executable from this environment)

1. `npm ci && npm run dev`, launch **Open Command Hub** and **Manage Command Hub** in Raycast — both register.
2. Confirm real extension icons render on command rows (after the `assets/` fix), section icons render in the dropdown/move menus (no empty squares).
3. With "All Sections" selected, confirm the Favorites virtual section is first and empty sections are hidden; confirm they still appear in the section filter and in Manage.
4. In Manage, click Favorites / Import/Export / Diagnostics / Add Items from Catalog rows — each opens its view; Import from Clipboard, Export, Reset and Refresh work from both commands and updates appear in the other command.
5. Select a section in Manage — the per-section item list opens (not a flat list).
6. Star an item — it stays in its section and appears under Favorites.
7. Run `npm run verify`.

UX iteration on the Command Hub MVP. Focused on catalog/favorites split, visual polish, a dedicated management command, reliability fixes and regression tests.

### Added

- **Favorites as a built-in view.** Favorites are no longer a section. A "Favorites" filter chip appears in the section dropdown next to "All Sections". Items are starred from their section row (⌘ S) or from the Browse Catalog view. Favorites are stored as stable references (`kind` + target key) in `HubConfig.favorites`, so an item stays in its natural section and also appears under Favorites without duplicating config data.
- **Browse Catalog view.** A separate `BrowseCatalog` component (reachable via ⌘⇧C or Configuration → Browse Catalog…) shows four catalog kinds: All Applications, All Extension Commands, Script Commands and Uncategorized. Each entry can be opened, revealed in Finder, copied, starred, or added to any section. The Uncategorized view shows catalog entries that are not yet referenced by any section or favorite.
- **Manage Command Hub command.** A second `manage-command-hub` entry point (`src/manage-command-hub.tsx` + `src/ui/manage-command-hub.tsx`) gives a dedicated management surface: sections, catalog, favorites count, import/export, diagnostics and reset.
- **v1 → v2 configuration migration.** Configurations with a "Favorites" section are migrated on parse: the section's items are converted to stable favorite references, items whose target already exists elsewhere are dropped, the Favorites section is removed, and a warning is surfaced. The schema accepts both version 1 and version 2.
- **Real icons.** Application items use `{ fileIcon: path }` when the bundle exists; Raycast command items use the extension's `iconPath` when available; script commands use the stored emoji. Catalog entries resolve icons through the same path.
- **Visual polish.** Placeholder is "Search apps and commands…". Raycast command rows show the extension title as subtitle instead of a redundant "Application" label. The main list uses `keepSectionOrder: true`.

### Changed

- **No bulk Applications seeding.** `buildDefaultConfig` no longer fills the Applications section with every discovered app. Only curated seeds (ChatGPT, Claude, VS Code, etc.) are added. The catalog browsing moves to the Browse Catalog view.
- **Curated seeds carry a `favorite` flag.** ChatGPT, Claude, Open App Folder and My Pull Requests are seeded as favorites via references, not duplicate items.
- **Cross-section target dedup on import.** The schema parser deduplicates identical targets within the same section (different sections can keep the same target). Import dedupe is handled per-section.
- **`raycast-env.d.ts`** (auto-generated by `ray`) is excluded from ESLint and Prettier instead of being fixed.

### Fixed

- **App launch** uses `resolveApplicationPath` to find the current bundle path from the catalog.
- **Third-party deeplinks** use version-aware script command deeplinks (Raycast 1 vs 2) via `environment.raycastVersion` / `RAYCAST_SCHEME`.
- **Zen scripts** are seeded into the Browser section via `SCRIPT_SECTION_HINTS`.
- **Refresh preserves user sections** because config seeding only happens on first run (`seededRef`).
- **Disabled/removed extensions** are handled gracefully: catalog discovery is best-effort and isolated per source.
- **No duplicates** in curated seeds: application seeds deduplicate by `bundle:<id>` / `path:<path>`; command seeds deduplicate by `id`.
- **Backward-compatible JSON config.** The schema accepts v1 and v2, migrates v1 automatically, and always writes v2.

### Tests

- 71 tests pass (10 files). New regression coverage: schema v1→v2 migration, favorites resolution/dedupe, defaults no-bulk-fill, uncategorized catalog diff, icon resolution, visual strings.

### API limits (unchanged, documented)

- No public Raycast API for listing installed extension commands; Command Hub reads read-only manifests.
- No public API for script command custom directories; only the default `~/.config/raycast/scripts` is scanned.
- `List.Section` has no icon prop; section icons appear in filter dropdowns and management views, not in section headers.
- No native save/open dialog; export/import use the clipboard.

### Manual verification

1. `npm ci && npm run dev`, open Raycast, launch **Open Command Hub** and **Manage Command Hub**.
2. Confirm nine sections (no Favorites section) and that only curated apps appear.
3. Star an item (⌘ S) and check it appears under the Favorites filter chip.
4. Open Browse Catalog (⌘⇧C), switch between All Applications / All Extension Commands / Script Commands / Uncategorized, add an entry to a section, star a catalog entry.
5. Export config, reset to defaults, import from clipboard — verify the overwrite confirmation and that v1 JSON with a Favorites section is migrated to v2 references.
6. Disable an extension command in Raycast and launch its item — confirm it is listed but Raycast shows the launch failure.
7. Rename a seeded file and refresh — confirm the missing-target warning.
8. Run `npm run verify`.
