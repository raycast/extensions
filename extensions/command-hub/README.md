# Command Hub

![Command Hub icon](media/extension-icon.png)

![macOS](https://img.shields.io/badge/platform-macOS-111111) ![Raycast](https://img.shields.io/badge/Raycast-extension-FF6363) [![MIT License](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)

Command Hub is a local, open-source Raycast extension for macOS that puts your applications, Raycast commands, script commands, links and files into your own sections. It is a personal launcher, not a replacement for Raycast's Root Search.

![Command Hub](media/01-command-hub.png)

## Screenshots

![Custom sections](media/02-custom-sections.png)

![Browse Catalog](media/03-browse-catalog.png)

![Manage Command Hub](media/04-manage-hub.png)

![Action panel](media/05-action-panel.png)

## Features

- Nine starter sections: Applications, AI Agents, Development, Data Analytics, Office & Research, Browser, System & Network, Productivity and Communication.
- **Favorites** is a built-in view (a filter chip in the section dropdown), not a section. With "All Sections" selected, Favorites is rendered as the first virtual `List.Section`, followed by non-empty curated sections; empty sections are hidden from the main view but stay in the configuration, the section filter and the Manage view. Items are starred from their section row (⌘ S), the Browse Catalog view or Manage → Favorites; the star is a stable reference to the item's target, so an item stays in its natural section and also appears under Favorites without duplicating config data.
- **Browse Catalog** view (⌘⇧C or Configuration → Browse Catalog…) shows All Applications / All Extension Commands / Script Commands / Uncategorized. Each catalog entry can be opened, revealed in Finder, copied, starred, or added to any section.
- **Manage Command Hub** command (`manage-command-hub`) gives a dedicated management surface: Management (Manage Sections, Add Items from Catalog, Favorites, Import / Export, Diagnostics) and Sections with item counters. Selecting a section opens its items with edit, move, reorder, delete, launch, reveal and copy-link actions. The Import / Export row has its own actions (Paste JSON / Clipboard, Export, Refresh Catalog, Reset), matching the main command.
- Create, rename, re-icon, reorder and delete sections. Empty sections can be removed directly; non-empty sections require choosing whether to move or delete their items and then confirming a destructive action.
- Add five item types: Application, Raycast Command, Script Command, URL and File/Folder.
- Search by title, description, type, section, section aliases, item aliases, keywords, bundle identifier, script name and URL host.
- Filter the list to one section, to Favorites, or search everything.
- Move items between sections, reorder items, edit and delete them.
- Real icons: application items show their bundle icon when it exists; Raycast command items resolve the installed extension's icon (`manifest.icon`, per-command `icon`, including `assets/` subpaths) from the live catalog and render it as an image instead of a generic file icon; script commands use their emoji. Section icon keys are validated against a fixed icon vocabulary with a folder fallback, so unknown keys never render empty squares.
- Discover installed applications through Raycast's public `getApplications()` API, installed extension commands from read-only manifests, and script commands from the default scripts directory.
- Versioned JSON configuration (v2) in Raycast `LocalStorage`, with validation, duplicate handling, import from clipboard or pasted JSON, export to clipboard, and a confirmed reset. v1 configurations with a Favorites section are migrated automatically: Favorites-section items become stable references and the section is removed.
- No shell execution, no telemetry, no network requests, and no access to Raycast databases, tokens, clipboard history or settings.

## Requirements

- macOS.
- Raycast 2.x. Raycast 1.x deeplinks are supported for script commands; the extension is developed and tested against Raycast 2.15.0.
- No account, API key, or network connection is required.

## Getting started

```bash
mise install
npm ci
npm run dev
```

Then open Raycast, search for **Open Command Hub** and run it. Raycast keeps the extension in development mode while `npm run dev` is running.

On first launch Command Hub builds a starter configuration from what it actually finds on the Mac. Missing seed entries are skipped rather than invented. You can then edit everything from the UI.

To produce a local build:

```bash
npm run build
```

The output is written to `dist/`.

## Usage

- **Enter** opens the selected item.
- **⌘ E** edits an item.
- **⌘ N** adds an item to the current section.
- **⌘ ⇧ M** opens section management.
- **⌘ ⇧ ←/→** moves a section or item up/down.
- **⌘ ⇧ C** copies the item's launch link.
- **⌘ ⇧ F** shows an application, file, script or extension manifest in Finder when it can be resolved.
- **⌘ S** stars / unstars the selected item (Favorites).
- Browse Catalog is available from the Configuration menu (it has no keyboard shortcut).
- **⌘ ⇧ M** opens section management.
- **⌘ ⇧ I** opens the Configuration submenu: import, export, refresh discovery, diagnostics and reset.
- **⌃ X** deletes an item or section after confirmation.

Section management supports creating, editing, reordering and deleting sections. A section is only deleted immediately when it is empty. When it contains items, Command Hub asks whether the items should be moved to another section or deleted, then asks for a final destructive confirmation.

The configuration submenu can export the current JSON to the clipboard. Import accepts the same JSON from the clipboard or from a pasted text field. Imports are validated and normalised before the replacement confirmation is shown.

## Architecture

```text
src/
  open-command-hub.tsx      Main List command, search, filters, favorites and actions
  manage-command-hub.tsx    Second entry: dedicated management command
  domain/
    types.ts                Schema types, limits, labels and config v2
    ids.ts                  Stable ID generation
    order.ts                Deterministic section/item ordering
    operations.ts           Pure create/update/move/delete/favorite operations
    schema.ts               JSON validation, normalisation, import/export and v1→v2 migration
    defaults.ts             Starter sections and catalog-driven seeding (no bulk Applications fill)
    favorites.ts            Favorite references, resolution, catalog diff and migration helpers
    catalog.ts              Discovered catalog types and stable target keys
    deeplinks.ts            Raycast deeplink builders and URL safety
    availability.ts         Installed/missing/unverified target checks
    search.ts               Search keywords for native Raycast filtering
  discovery/
    applications.ts         getApplications() adapter
    application-mapping.ts  Pure application normalisation/deduplication
    extensions.ts           Read-only installed extension manifest adapter
    scripts.ts              Read-only script command metadata adapter
    catalog.ts              Isolated, best-effort catalog aggregation
    paths.ts                Raycast configuration paths
  storage/
    config-storage.ts       Versioned JSON in LocalStorage
  hooks/
    use-catalog.ts          Cached catalog discovery and refresh
    use-config.ts           Configuration loading, seeding and persistence
  launch/
    open-item.ts            Launch and reveal adapters
  ui/
    item-form.tsx           Add/edit item form for all five types
    section-form.tsx        Create/edit section form
    manage-sections.tsx     Section list and delete flow
    favorites-list.tsx      Built-in Favorites view (virtual section, star/unstar, add to section)
    section-items.tsx       Items of one curated section (edit, move, reorder, delete)
    browse-catalog.tsx      Catalog browsing with add-to-section and favorite actions
    manage-command-hub.tsx  Management command view
    import-config.tsx       Paste-JSON import form
    import-helpers.ts       Import confirmation and warning formatting
    diagnostics.tsx         Local discovery/config diagnostics
    icons.ts                Section icon vocabulary and item icon resolution
    toast.ts                Shared error/success toasts
  utils/                    String and path helpers
  tests/                      Vitest unit and adapter tests (100 tests)
assets/                     Extension icon (512 × 512 PNG + SVG source)
```

The domain layer has no Raycast imports and is unit tested directly. The UI calls pure operations and persists the returned configuration. Discovery adapters are isolated so one failing source (for example a missing scripts directory) does not make the rest of the hub unusable.

### Configuration format

```json
{
  "version": 2,
  "sections": [
    {
      "id": "section-applications",
      "title": "Applications",
      "icon": "app",
      "aliases": ["apps"],
      "order": 0
    }
  ],
  "items": [
    {
      "id": "item-github-prs",
      "title": "My Pull Requests",
      "type": "raycast-command",
      "sectionId": "section-applications",
      "icon": "",
      "description": "Open my pull requests",
      "keywords": ["GitHub"],
      "aliases": ["PRs"],
      "order": 0,
      "createdAt": "2026-01-02T03:04:05.000Z",
      "updatedAt": "2026-01-02T03:04:05.000Z",
      "target": {
        "ownerOrAuthor": "raycast",
        "extensionName": "github",
        "commandName": "my-pull-requests",
        "extensionTitle": "GitHub",
        "commandTitle": "My Pull Requests"
      }
    }
  ],
  "favorites": [{ "kind": "raycast-command", "key": "raycast/github/my-pull-requests" }],
  "createdAt": "2026-01-02T03:04:05.000Z",
  "updatedAt": "2026-01-02T03:04:05.000Z"
}
```

Target shapes:

| Type              | Target fields                                                                     |
| ----------------- | --------------------------------------------------------------------------------- |
| `application`     | `path` (absolute `.app` bundle), optional `bundleId`                              |
| `raycast-command` | `ownerOrAuthor`, `extensionName`, `commandName`, optional titles; or a `deeplink` |
| `script-command`  | `path`, `commandSlug`, optional `deeplink` and `packageName`                      |
| `url`             | `url`                                                                             |
| `file`            | `path`, optional `isDirectory`                                                    |

IDs are opaque stable strings generated with `crypto.randomUUID()`. `order` values are explicit but are always renumbered deterministically on save.

Imports reject unsupported versions, non-object roots, too many sections/items and dangerous targets. They normalise ordering, replace duplicate IDs, rename duplicate section titles, reassign orphaned items to the first section, deduplicate identical targets in the same section, and report the adjustments in the confirmation dialog. Version 1 configurations are migrated: a Favorites section's items become stable favorite references and the section is removed.

## Discovery details and limitations

### Applications

Applications come from Raycast's public `getApplications()` API. Only applications Raycast returns are listed. A missing app is shown with a warning and is not launched.

### Raycast commands

Raycast has no public API for listing installed extension commands. Command Hub reads the public manifests at:

```text
~/.config/raycast/extensions/<extension-folder>/package.json
```

It reads only `name`, `title`, `author`/`owner`, `description`, `categories`, `icon`, `platforms` and `commands`. Command-level `icon` values are honored with a fallback to the extension manifest icon; both `assets/` subpaths and flat paths are resolved inside the extension directory (paths escaping it are rejected). The extension reads no bundles, caches, databases or private settings. Command Hub excludes its own manifest.

The deeplink format is:

```text
raycast://extensions/<owner-or-author>/<extension-name>/<command-name>
```

Manifests prove that an extension is installed, **not that it is enabled**. Raycast does not expose the enabled state publicly. A disabled command can therefore appear as "Installed" but fail when launched. Use **Copy Deeplink** in Raycast and add the command as a custom deeplink if you need to pin an exact link.

### Script commands

Command Hub recursively reads the default scripts directory:

```text
~/.config/raycast/scripts
```

Only executable, regular files with a supported script extension and valid metadata are discovered. The first 16 KB are read; scripts are never executed during discovery. A script needs at least:

```bash
#!/bin/bash
# @raycast.schemaVersion 1
# @raycast.title My Script
# @raycast.mode compact
```

The command slug is derived from `@raycast.title`. Raycast 2 uses:

```text
raycast://extensions/raycast/script-commands/<title-slug>
```

Raycast 1 used:

```text
raycast://script-commands/<title-slug>
```

The launcher selects the format from `environment.raycastVersion`. Custom script directories are not scanned because Raycast does not expose them publicly. Add a custom script through the form; you can also paste a copied deeplink when the automatic slug is not sufficient. Scripts in custom directories must still be enabled in Raycast.

Symlinked scripts are intentionally skipped by discovery and validation. Duplicate title slugs are flagged and are not auto-added to starter sections, because Raycast cannot disambiguate them by title alone.

### Quicklinks and URLs

Quicklinks live in Raycast's private data. Command Hub does not read them. Add any URL or quicklink target manually with the URL type. `file:`, `javascript:`, `data:` and `vbscript:` URLs are rejected. Raycast links must use the Raycast Command or Script Command type rather than the URL type.

### Other limitations

- `List.Section` has no icon prop in the public API. Section icons are used in the section filter, management screen and move menus, but not in the main section header.
- Sections are reordered with actions, not drag and drop.
- Export is JSON copied to the clipboard; import is either clipboard JSON or JSON pasted into the form. There is no file picker in this workflow.
- Deleting a section with items always requires an explicit choice and a final destructive alert.
- Configuration is stored in the extension's `LocalStorage`. Removing the extension or clearing its data also removes the configuration.
- Product version is `0.3.0`; the stored configuration schema is independently versioned as `2`.
- Open and Manage reject stale snapshot writes when they detect a newer `updatedAt`. Writes are serialised within one command process. Raycast exposes no atomic compare-and-swap operation for `LocalStorage`, so two separate Raycast processes can still race at the final write; detected conflicts fail visibly rather than silently overwriting the newer snapshot.
- Discovery is a point-in-time snapshot. Use **Configuration → Refresh Catalog** after installing or removing apps, extensions or scripts.
- Script command deeplink formats are Raycast implementation details and may change in future versions.
- The extension is intentionally local-only: no telemetry, analytics, AI calls, remote sync or Store publication.

## Privacy and safety

- No network requests are made by Command Hub.
- Discovery reads only public manifests and script headers. Raycast databases, clipboard history, tokens, credentials and private settings are never read.
- The clipboard is accessed only when the user explicitly chooses import or export.
- Imported configuration cannot execute shell commands or scripts. Targets are limited to applications, files, safe URLs, verified Raycast command links and Raycast script-command links.
- Opening a script command delegates execution to Raycast through a deeplink. Command Hub itself never spawns a shell.
- Launch targets are opened with Raycast's `open()` API. Application targets must be absolute `.app` bundles on import.

## Store readiness

The extension uses read-only discovery of local application data and Raycast extension manifests under the local Raycast configuration directory. It does not modify those manifests, inspect Raycast databases, or access credentials. Manifest discovery proves that a command is installed, not that it is enabled. This local filesystem inspection should be explicitly disclosed in a Store submission and may require confirmation from Raycast reviewers because it is outside the public extension-command listing API. Store acceptance also requires the normal README, metadata, distribution-build and manual runtime review; `ray build` alone is not Store approval.

## Development

```bash
npm run dev         # Raycast development mode
npm run lint        # ray lint: manifest, icons, ESLint and Prettier
npm run check-types # TypeScript strict type check
npm test            # Vitest unit and adapter tests
npm run build       # production build into dist/
npm run verify      # lint + types + tests + build
```

The test suite covers ordering/normalisation, domain operations, schema validation and import handling (including v1→v2 migration), deeplink generation and URL safety, application mapping, extension manifest parsing/discovery with temporary fixtures, script metadata/discovery with temporary fixtures, starter seeding (no bulk Applications fill), favorites references, search keywords and availability checks.

Live discovery was also checked on a Mac with Raycast 2.15.0: the installed extension manifest adapter found 80 commands, and the script adapter found the three `Zen` scripts (`Zen Personal`, `Zen Profile Manager`, `Zen Russian Services`).

## Changelog

See [`CHANGELOG.md`](./CHANGELOG.md) for the v2 and v2.1 iterations: Favorites as references, the Favorites virtual section shown first under All Sections, the Browse Catalog view, the separate Manage Command Hub command (with section-scoped item management instead of a flat item list), extension and section icon resolution fixes, hidden empty sections in the main view, shared configuration storage and v1 configuration migration.

## Manual verification checklist

1. Run `npm ci && npm run dev`, open Raycast and launch **Open Command Hub**.
2. Confirm the nine default sections and check that applications that are actually installed appear. Missing seed entries should not appear.
3. Search for an application name, a description word, a section alias and a Raycast extension name.
4. Add one item of each type: an application, a discovered Raycast command, the `Zen Personal` script, an URL and a file/folder.
5. Edit an item, change its section, move it up/down, and filter the list to that section.
6. Create a section with an icon, rename it, reorder it, delete it while empty, then delete a non-empty section using both "move items" and "delete items" paths.
7. Export the configuration, reset to defaults, then import the exported JSON from the clipboard and paste field. Verify the overwrite confirmation and adjustment warnings.
8. Import malformed JSON, an unsupported version, a `javascript:` URL and a relative file path; confirm that each is rejected or skipped with a visible reason.
9. Disable an installed extension command in Raycast and launch its item. It should still be listed as installed because manifests do not expose enabled state, and Raycast should show the launch failure.
10. Rename a file used by a File item and refresh; confirm the missing-target warning and that no invalid launch is attempted.
11. Run `npm run verify`.

## License

MIT. Command Hub is not affiliated with Raycast. Raycast and its logo are trademarks of Raycast Technologies Ltd.
