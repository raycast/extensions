# Shortcut Library

Raycast extension to manage and fuzzy-search your own custom keyboard shortcuts, the ones you configure in your apps (Karabiner layers, editors, window managers) and want a reminder of. Inspired by Omarchy's keybindings browser.

## Features

- **Browse** shortcuts in a grouped, fuzzy-searchable list. Type keys (`hyper o g`), an action name (`ghostty`), or a tag (`terminal`) to filter.
- **Active App** section shows shortcuts for the frontmost app at the top; press `⌘↩` on a matching row to send its shortcut to the active app on macOS.
- **Add / Edit** shortcuts with an in-place form, optional app picker, searchable tag picker (existing + create new), special keys, modifier palette, and macOS hotkey recorder; duplicate or delete individual rows.
- **Add Shortcut** command opens the add form directly.
- **Pin** shortcuts to keep them in a dedicated section and reorder adjacent pins.
- **Filter** by category or tag from the ⌘P menu.
- **Import & merge** a JSON file or pasted text. Rows that match on `title`, `keys`, and app identity are skipped, so existing data stays intact.
- **Discover** active app menu shortcuts (macOS, requires Accessibility permission) and macOS menu shortcut customizations (`NSUserKeyEquivalents`). See below.
- **Export** the full collection to the clipboard or a timestamped JSON file in `~/Downloads`.

## Commands

| Command            | Description                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------- |
| Browse Shortcuts   | Grouped, fuzzy-searchable list. `⌘N` add, `⌘E` edit, `⌘↩` send shortcut, `⌘K` all actions.    |
| Add Shortcut       | Opens the Add Shortcut form directly.                                                         |
| Discover Shortcuts | Browse active app menu shortcuts (run/add) or scan and import System Settings menu overrides. |

## Discovering shortcuts

**Discover Shortcuts** has two sources:

- **Active App Menu** reads the frontmost app's live menu bar via Accessibility. You can run menu items or add individual shortcuts to your library.
- **System Overrides** scans macOS menu shortcut customizations from **System Settings → Keyboard → Keyboard Shortcuts → App Shortcuts** (`NSUserKeyEquivalents`) and lets you review-import them per app.

System Overrides only sees system-level menu customizations. Shortcuts configured inside apps (Zed, Ghostty, tmux, browsers, Karabiner…) are not exposed by macOS; import those via **Import from JSON** instead.

Re-importing System Overrides replaces previously discovered entries that changed in the app. Editing or duplicating an imported entry detaches it from future runs.

## Data model

Stored in Raycast `LocalStorage` under the `shortcuts` key as one JSON array:

```json
[
  {
    "id": "u3lt5",
    "category": "Karabiner Apps",
    "app": "Ghostty",
    "appBundleId": "com.mitchellh.ghostty",
    "title": "Ghostty",
    "keys": "Hyper + O, G",
    "tags": ["app"]
  }
]
```

## Development

```sh
npm install
npm run dev      # hot-reloads in Raycast
npm run lint
npm test         # unit tests for import/merge/normalize logic
npm run build
```
