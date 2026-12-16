# Dock Launcher

Stop reaching for the Dock with your mouse: open your Dock apps from Raycast without leaving the keyboard.

- **Separators and groups.** Split your apps into groups, name them and reorder everything from the keyboard. The list is independent of your Mac's Dock: it starts as an exact copy of it, and you can reset it to match the Dock at any time.
- **A separate list of favorites.** Keep the apps you really use every day apart from the less important ones. Favorites and All Apps each have their own order and their own groups.
- **Your own set of apps.** Add any installed app to the list or remove one from it, whatever is in the Dock.

## Features

### App list

- On first run the list is filled with the apps from your Dock (Finder included), and Dock spacers become separators in the list.
- `↵` opens the app. If the app was moved, it is found by its bundle identifier; if it cannot be found, it is marked "Not Found".
- Running apps have a dot on the right. The status updates while the command is open.
- A running app can be quit with the "Quit Application" action (`⌃Q`).

### Favorites and all apps

The command has two modes:

- **Favorites** shows only your favorites.
- **All Apps** shows every app, with a star next to the name of each favorite.

Switch with `⇧⌘A` or the dropdown to the right of the search bar. The shortcut is shown in the title of the open dropdown.

The command opens in Favorites if you have any, otherwise in All Apps. After that the mode changes only when you switch it: adding an app to favorites does not switch the list. If you have no favorites yet, the Favorites mode shows a hint on how to add them.

Add an app to favorites or remove it with `⇧⌘F`.

### Search

Search always covers every app in the extension, including in the Favorites mode. Matching apps are shown as one flat list, without groups or gaps. In search results the reordering and separator actions are hidden; opening, quitting, favorites and removing from the list remain.

### Two independent lists

Favorites and all apps are stored as two separate lists. Each has its own app order, its own separators and its own group names, so changes in one mode do not affect the other.

- A new favorite goes to the end of the favorites list.
- "Remove from Favorites" removes the app from favorites only.
- "Remove from List" removes the app from both lists.
- "Add Application…" in the Favorites mode adds the app to favorites at the chosen position, and to the end of the full list.

### Order and groups

- **Move Up / Move Down** moves the app one position; across a separator the app moves into the neighboring group.
- **Pick Up to Move…** picks an app up and drops it above or below any other app: a keyboard replacement for drag and drop.
- **Add Separator Above / Below** splits the list into groups.
- **Name Group… / Rename Group…** gives a group a name. A named group is shown as a header with the number of apps; an unnamed separator is shown as an empty gap between groups.
- **Remove Separator Above Group** merges the group with the previous one.

### Managing the list

- **Add Application…** adds any installed app.
- **Add New Apps from Dock** adds apps that have appeared in the Dock and are not in the list yet.
- **Reset to Dock** replaces the full list with the current contents of the Dock and clears favorites.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Open app | `↵` |
| Switch Favorites / All Apps | `⇧⌘A` |
| Add to / remove from favorites | `⇧⌘F` |
| Quit app | `⌃Q` |
| Pick up to move / cancel move | `⇧⌘M` |
| Move up / down | `⇧⌘↑` / `⇧⌘↓` |
| Remove from list | `⌃X` |
| Separator below / above | `⌘S` / `⌘D` |
| Name or rename group | `⌘E` |
| Remove separator above group | `⌃⇧X` |
| Add application | `⌘N` |
| Add new apps from Dock | `⌘R` |

These are the defaults; any of them can be changed.

### Changing shortcuts

Shortcuts are set in the extension preferences: use the "Change Shortcuts…" action in the action menu (`⌘K`) or go to Raycast Settings → Extensions → Dock Launcher. Each action has its own text field.

- Format: the modifiers `cmd`, `ctrl`, `opt`, `shift` and a key, joined with a plus: `cmd+shift+a`, `ctrl+up`, `opt+1`. Symbols work too: `⇧⌘A`.
- `none` leaves the action without a shortcut.
- At least one of `cmd`, `ctrl`, `opt` is required; otherwise the key would be typed into the search bar.
- Shortcuts used by Raycast itself (`⌘K`, `⌘W`, `⌘Q`, `⌘P`, `⌘,`, `⌘↵`) are not accepted.

If a preference is mistyped, is taken by Raycast or repeats the shortcut of another action, a message says so when the command opens; a mistyped preference falls back to the default shortcut. Changes apply the next time the command opens. The title of the mode dropdown shows the current shortcut.

## How it works

| File | Contents |
| --- | --- |
| `src/dock.tsx` | The command: list, modes, all actions, the forms for adding an app and naming a group |
| `src/lib/use-dock-items.ts` | Storing the two lists in `LocalStorage` and migrating data from the old format |
| `src/lib/items.ts` | Types and pure functions over the list: moving, separators, groups |
| `src/lib/dock.ts` | Reading pinned apps from the Dock settings (`defaults export com.apple.dock`) |
| `src/lib/shortcuts.ts` | Keyboard shortcuts: reading from extension preferences, parsing and validation |
| `src/lib/running.ts` | Detecting running apps (`lsappinfo`) and quitting them |

The lists are stored under the `lists-v2` key as `{ all, favorites }`. Data in the previous format (`items-v1`, one list with a favorite flag) is migrated automatically on first run.

## Development

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

```bash
npm run lint
```

## Tried and dropped

- **Hiding apps** (a short list without the hidden ones) was replaced by favorites.
- **Running-app dot to the left of the icon**: Raycast cannot place anything to the left of the icon, so the dot had to be drawn into the icon image, which made the icons smaller. The dot went back to the right.
