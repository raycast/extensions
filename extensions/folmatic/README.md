# Folmatic for Raycast

Drive [Folmatic](https://folmatic.com/?ref=raycast), the fast, native file manager
for Mac built for the keyboard, straight from Raycast: open folders, switch tabs,
jump to favorites and tab sets, reveal recent downloads, run saved searches, browse
tags and run any app command — without touching the mouse.

![The Folmatic command in Raycast, listing its features with their aliases](metadata/folmatic-1.png)

Folmatic is a paid app: a one-time purchase of US$39 (before tax) for two Macs,
with a free 14-day trial of every feature and no license key needed to start. See
[Pricing](https://folmatic.com/pricing/?ref=raycast).

## Setup

1. [Download Folmatic](https://folmatic.com/download/?ref=raycast) and open it once.
2. Set an alias for the **Folmatic** command under _Raycast Settings → Extensions →
   Folmatic_. The examples below use `f`.
3. Open Raycast, type `f fav dow` and press `↵`: your Downloads favorite opens in
   Folmatic.

The [Folmatic user guide](https://folmatic.com/guide/integration/?ref=raycast) covers the
extension in more detail.

## Usage

**Folmatic** (alias `f`) reaches every feature below from one place. Type the
alias, a space, then a feature and its arguments in the argument box:

- An action (`open`, `search`, `copy`, …) runs straight away.
- A list (`fav`, `tabs`, `recent`, …) opens filtered by the rest of the text. When
  the text is exactly an item's name (`f fav Downloads`, `f set Work`), that item
  opens at once.
- `f` alone opens a menu of all the features. Keep typing in the search bar:
  `↵` on a feature fills in its name, and the list updates as you type its arguments.

| Feature    | Alias        | Arguments                  | What it does                                                                             |
| ---------- | ------------ | -------------------------- | ---------------------------------------------------------------------------------------- |
| `open`     | `o`          | `[path]`                   | Opens a folder or reveals a file; no path: the clipboard path                            |
| `newtab`   | `nt`         | `[path]`                   | Same, in a new tab                                                                       |
| `newwin`   | `nw`         | `[path]`                   | Same, in a new window                                                                    |
| `reveal`   | `r`          | `<path>`                   | Shows the item selected in its folder                                                    |
| `tabs`     | `tb`         | `[filter]`                 | Open tabs; `↵` switches to one                                                           |
| `recent`   | `rc`         | `[filter]`                 | Recent folders                                                                           |
| `fav`      | `f`          | `[name]`                   | Favorites                                                                                |
| `set`      | `ts`         | `[name]`                   | Tab sets                                                                                 |
| `dl`       | `downloads`  | `[filter]`                 | Recent downloads                                                                         |
| `latest`   | `ld`         |                            | Reveals the newest download                                                              |
| `front`    | `doc`        |                            | Reveals the front app's document                                                         |
| `server`   | `sv`, `srv`  | `[name]`                   | Servers: connect (`⌘↵` in the other pane), disconnect, add one                           |
| `layout`   | `pl`         | `[name]`                   | Pane layouts of the front window                                                         |
| `search`   | `/`          | `<query> [in <folder>]`    | Searches the current (or given) folder and its subfolders                                |
| `find`     | `adv`        | `[folder]`                 | Advanced Search                                                                          |
| `saved`    | `ss`         | `[name]`                   | Saved searches                                                                           |
| `tag`      | `tg`         | `[name]`                   | Tags; an exact name shows the tagged items in Folmatic                                   |
| `sel`      | `s`          | `[filter]`                 | The items selected in Folmatic                                                           |
| `new`      | `nf`         | `[template]`               | New file from a template                                                                 |
| `paste`    | `p`, `pa`    |                            | Pastes the clipboard into the current folder: files, or an image or text saved as a file |
| `mkdir`    | `nd`         |                            | New folder in the current folder                                                         |
| `term`     | `tm`         | `[folder]`                 | Folmatic's terminal                                                                      |
| `iterm`    | `it`         | `[folder]`                 | New iTerm tab                                                                            |
| `col`      | `collection` | `[filter]`                 | The Collection's items, and what to do with them (copy or move here, compress…)          |
| `rename`   | `rn`         | `[preset]`                 | Batch Rename presets: rename the selection (`⌘↵` opens the window)                       |
| `convert`  | `cv`         | `[preset]`                 | Image Converter presets: convert the selected images (`⌘↵` opens the window)             |
| `rule`     | `ru`, `auto` | `[name]`                   | Automation rules: run now (`⌘↵` edits), run all, new rule, on/off                        |
| `copy`     | `cp`         |                            | Copies the current folder's path                                                         |
| `addfav`   | `af`         | `[path] [name] [#group]`   | Adds the current (or given) folder to favorites; quote a path with spaces in it          |
| `cmd`      | `c`, `>`     | `[filter \| id key=value]` | Any app command, e.g. `f cmd view.icon`, `f cmd sort.by key=size`                        |
| `settings` | `pref`       | `[section \| text]`        | Opens a Settings section or searches settings                                            |
| `config`   | `cfg`        | `[filter]`                 | YAML settings files                                                                      |

Text starting with `/`, `~` or `.` is a path to open (`f ~/Code`). Relative paths
are resolved in Folmatic's current folder. While you type a path, the list shows
completions: `↵` acts on one, and `⌘→` completes the path in the search bar. Other
text offers a search for it, or runs it as a command id when it looks like one
(`view.icon`). An alias picks its feature only once you type a space after it,
so `f` doesn't jump into favorites before you finish typing `fav` (with the command's alias `f` too: `f f dow` = `f fav dow`).

## How it works

Lists come straight from the app's YAML files — `favorites.yaml`, `tabsets.yaml`,
`searches.yaml` and the app-written `state.yaml` (current folder, open tabs,
recents, the front tab's selection and the Collection), `config.yaml` (tags, new-file
templates, pane layouts, archive presets), `renames.yaml`, `converts.yaml`, `servers.yaml`,
`automation.yaml` and `layouts.yaml` — so they always match the app. The config folder is found the same way
the app finds it: `~/.config/folmatic/location.yaml` if it names one, otherwise
`~/.config/folmatic`. The **Folmatic · Config Folder** preference is only needed
when the app runs with `FOLMATIC_CONFIG_DIR`.

`addfav` is the one feature that writes: it appends to
`favorites.yaml` keeping its comments (the previous version goes to
`favorites.yaml.bak`), and the app reloads the file live.

The lists share one set of actions: `↵` open, `⌘↵` new
tab, `⌘⇧↵` new window, `⌘⇧F` reveal in Folmatic, `⌘T` Folmatic's terminal,
`⌘⇧T` iTerm tab, `⌘⇧C` copy path. For files, `↵` opens and `⌘↵` reveals.

`cmd` lists every command of the app (Help → Command List in the app) except its
`debug.*` test commands, with the app's titles and shortcuts. A command with a fixed set of
arguments is listed once per choice (sort and group keys, themes, guides, tab and pane numbers,
server types, Collection actions), and the commands that take a name once per item of your YAML
files, read when the list opens: pane layouts (`config.yaml`), Batch Rename presets
(`renames.yaml`), Image Converter presets (`converts.yaml`), Compress and Extract presets (`config.yaml`), servers (`servers.yaml`),
Automation rules (`automation.yaml`) and folders with a saved layout (`layouts.yaml`). Commands
that need a path or a name typed in have their own features instead (`open`, `reveal`, `tabs`,
`fav`, `set`, `search`, `saved`, `tag`). You can also type any command id directly.

`dl` and `latest` read the **Folmatic ·
Downloads Folder** preference (`~/Downloads` by default; symlinks are followed).
`front` reads the front window's `AXDocument` (the file
behind the title bar's proxy icon) through System Events, so it needs the
Accessibility permission below; browsers and apps without documents report none.

The app writes a link key to `.link-token` in the config folder, and every link from
Raycast carries it, so commands run without the app asking first. Without the key,
the app asks before running a command that changes something.

Actions are `folmatic://` links, so any route the app supports works from here too,
e.g. `folmatic://command/<command.id>?arg=value` (ids are listed under Help → Command
List in the app).

## Requirements

- [Folmatic](https://folmatic.com/download/?ref=raycast) installed. Until it is,
  the command offers its download page.
- `front` and offering the selected text need Raycast listed under
  _System Settings → Privacy & Security → Accessibility_.
- `iterm` and the `⌘⇧T` action need iTerm2, and macOS must allow Raycast to
  control it under _System Settings → Privacy & Security → Automation_.
