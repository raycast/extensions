# Folder Jump

Fast, accurate folder search for Raycast — including the hidden folders Spotlight never shows you (`~/.ssh`, `~/.config`, `~/.claude/skills`, …), project folders found by what they are about, and results that learn from what you pick.

## Why

Spotlight (and every extension built on it) does not index hidden folders or anything inside them. Folder Jump keeps its own index of your folders, so a search for `ssh`, `config` or `raycast scripts` lands where you expect.

## Features

- **Finds hidden folders** — `.ssh`, `.config`, `.claude/…` and everything below them.
- **Fast** — the index is a plain file loaded in milliseconds; each keystroke ranks ~20,000 folders in about 5–15 ms. The index is rebuilt in the background (with [`fd`](https://github.com/sharkdp/fd) when installed, or a built-in scanner otherwise).
- **Ranking modelled on VS Code Quick Open and JetBrains Go to File** — exact > prefix > whole word > substring > fuzzy, camelCase and separator aware (`sas` → `ShopApiService`), path queries (`work/devenv`), multi-word queries (`claude skills`). Project roots rank above folders deep inside them.
- **Search by meaning, three ways — all offline**
  1. **Your keywords** — map any word to a folder (`dotfiles  ~/.config`). Typing it puts the folder first.
  2. **Project descriptions** — for folders that look like projects (`.git`, `package.json`, `composer.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, …), Folder Jump reads the README intro, manifest description/keywords and git remote name. Search `bastion` and find the repo whose README says “bastion”, in any language (`開発環境` works too).
  3. **Learns from your picks** — open a folder from a query and that query will rank it higher next time.
- **Explains every match** — tags such as `keyword: infra`, `README: bastion` or `learned from "gate"` show why a folder is in the list.
- **Frecency** — folders you open often and recently come first; if [zoxide](https://github.com/ajeetdsouza/zoxide) is installed, its scores are used as well.
- **Ignore rules like an IDE** — one global ignore file in `.gitignore` syntax, per-folder `.fdignore` / `.ignore` files, optional respect for each repo's `.gitignore`, and an **Exclude Folder** action on any result.

## Commands

| Command | What it does |
|---|---|
| **Search Folders** | Search and open folders. Empty query shows your recent and frequent folders. |
| **Refresh Folder Index** | Rescans in the background every 30 minutes; run it manually after creating many folders. |
| **Edit Folder Ignore Rules** | Opens `~/.config/folder-jump/ignore`. |
| **Edit Folder Keywords** | Opens `~/.config/folder-jump/keywords`. |

### Actions in Search Folders

| Shortcut | Action |
|---|---|
| `↵` | Primary action (Finder by default — change it in preferences) |
| `⌘↵` / `⌥↵` | The other two of: Open in Finder, Open in Terminal, Open in Editor |
| `⌘⇧F` | Show in Finder |
| `⌘⇧C` | Copy path |
| `⌘⇧K` | Add a keyword for this folder |
| `⌘⇧X` | Exclude this folder from the index |
| `⌘R` | Rescan now |

“Open in Terminal” opens a new tab in Warp when Warp is your terminal; other terminals receive the folder path.

## Configuration

### Preferences

| Preference | Default | Notes |
|---|---|---|
| Search Roots | `~` | Comma-separated. |
| Max Depth | 8 | Levels below each root. |
| Hidden Folders | on | Index folders starting with a dot. |
| Git Ignore | off | When on, each repo's `.gitignore` also hides folders (generated folders disappear, but so do ignored ones like `storage/`). |
| zoxide | on | Boost by zoxide scores when installed. |
| Terminal / Editor | Terminal / VS Code | Apps used by the open actions. |
| Primary Action | Finder | What `↵` does. |

### Ignore rules — `~/.config/folder-jump/ignore`

Created on first run with sensible defaults (`node_modules/`, `.git/`, build output, package caches, `~/Library`, editor extension folders, …). `.gitignore` syntax:

```gitignore
node_modules/          # any folder named node_modules, at any depth
/Library/              # ~/Library only (anchored to the search root)
!/Library/Mobile Documents/   # re-include something
```

Drop a `.fdignore` or `.ignore` file into any folder to skip things below it.

### Keywords — `~/.config/folder-jump/keywords`

```text
# keyword   path
ssh         ~/.ssh
dotfiles    ~/.config
gateway     ~/dev/acme-gate
```

A keyword can point to several folders; the one you use more wins.

## Privacy

Everything stays on your Mac. The index, your history and learned picks are stored in the extension's support folder; your ignore and keyword files are plain text in `~/.config/folder-jump`. Nothing is sent over the network.

## Development

```bash
npm install
npm run dev        # load into Raycast
npm test           # unit tests (scanner, ranking, semantic tiers)
npm run bench      # index + search timings on your home folder
npm run lint
```
