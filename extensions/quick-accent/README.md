<div align="center">
<img src="./assets/extension-icon.png" alt="Quick Accent" width="100">

# Quick Accent

[![Raycast Store](https://img.shields.io/badge/Raycast-Store-FF6363?style=flat-square&logo=raycast&logoColor=white)](https://www.raycast.com/muhammadrizo/quick-accent)
[![License MIT](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)](LICENSE)
[![Follow @muhammadrizo-y](https://img.shields.io/github/followers/muhammadrizo-y?label=Follow%20muhammadrizo-y&style=social)](https://github.com/muhammadrizo-y)
[![Stars](https://img.shields.io/github/stars/muhammadrizo-y/quick-accent?style=social)](https://github.com/muhammadrizo-y/quick-accent/stargazers)

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-FFDD00?logo=buymeacoffee&logoColor=%2318181B&style=for-the-badge)](https://buymeacoffee.com/muhammadrizo)
[![X / Twitter](https://img.shields.io/badge/X%20%2F%20Twitter-000000?logo=x&style=for-the-badge)](https://x.com/muhammadrizo_y)

**Quickly insert accented characters from selected text, a command argument, or by searching all characters.**

</div>

![Quick Accent](metadata/quick-accent-1.png)

Quick Accent is a Raycast extension for inserting accented characters easily (such as `é`, `ö` or `ğ`). Inspired by [PowerToys](https://learn.microsoft.com/en-us/windows/powertoys/)' [Quick Accent](https://learn.microsoft.com/en-us/windows/powertoys/quick-accent) feature.

## Features

- **Search Characters** — Search 1100+ accented characters and symbols
- **Argument** — Enter a single-character argument to see its options
- **Selected Text** — Select a single-character and launch the command to see its options
- **Paste to Active App or Copy** — Paste the character to insert or replace. Or copy it to your clipboard
- **Copy Unicode** — Copy a character's unicode
- **Usage Frequency** — Characters will be sorted by usage frequency. You can turn this off in extension preferences
- **Pin Characters** — Pin your most used characters to access them quickly
- **Save as Snippet** — Save characters as Raycast Snippets to expand them with a keyword
- **Manage Character Sets** — Open the `Manage Character Sets` command to enable or disable character sets (language and special sets)

## Commands

| Command | Mode | Description |
| --- | --- | --- |
| Insert Accented Character | `view` | Search all characters, or see filtered options for the selected text or argument, then paste them |
| Manage Character Sets | `view` | Enable or disable 41 language and 6 special sets |

## Actions

| Action | macOS Shortcut | Windows Shortcut | Description |
| --- | --- | --- | --- |
| Paste | <kbd>↵</kbd><sup>1</sup> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>V</kbd> | <kbd>↵</kbd><sup>1</sup> / <kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>V</kbd> | Paste character to active app |
| Copy to Clipboard | <kbd>⌘</kbd><kbd>↵</kbd><sup>1</sup> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>C</kbd> | <kbd>Ctrl</kbd><kbd>↵</kbd><sup>1</sup> / <kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>C</kbd> | Copy character to clipboard |
| Copy Unicode | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>C</kbd> | <kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>C</kbd> | Copy unicode to clipboard |
| Pin/Unpin Character | <kbd>⌘</kbd><kbd>.</kbd> | <kbd>Ctrl</kbd><kbd>.</kbd> | Pin character to the top or unpin |
| Save as Snippet | <kbd>⌘</kbd><kbd>S</kbd> | <kbd>Ctrl</kbd><kbd>S</kbd> | Save character as a Raycast Snippet |
| Reset Ranking | <kbd>⌘</kbd><kbd>R</kbd> | <kbd>Ctrl</kbd><kbd>R</kbd> | Reset usage frequency ranking for a character |

1. Use the `Primary Action` preference in the `Insert Accented Character` command preferences to swap the `Paste` and `Copy to Clipboard` actions and their <kbd>↵</kbd> or <kbd>⌘</kbd><kbd>↵</kbd>/<kbd>Ctrl</kbd><kbd>↵</kbd> shortcuts

## Preferences

| Preference | Values | Default |
| --- | --- | --- |
| Sort characters by usage frequency | Checkbox — enable/disable usage frequency sorting | On |
| Primary Action | Paste to Active App / Copy to Clipboard | Paste to Active App |

---

## Development

### Project Structure

```
quick-accent/
├── src/
│   ├── insert-accented-character.tsx # The main grid command
│   ├── manage-character-sets.tsx     # The list command for managing character sets
│   └── utils/                        # Character mapping, character sets and SVG data URI for Grid.Item content
├── assets/                           # Extension icons
├── metadata/                         # Store screenshots
├── package.json
└── tsconfig.json
```

### Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start in development mode with hot reload |
| `npm run build` | Build for production |
| `npm run lint` | Run Raycast ESLint config |
| `npm run fix-lint` | Auto-fix lint issues |
| `npm run publish` | Publish to the Raycast Store |

Verification is `npm run build` and `npm run lint`.

### Clone & Run

```sh
git clone https://github.com/muhammadrizo-y/quick-accent.git
cd quick-accent
npm install
npm run dev
```

### Tech Stack

| Package | Role |
| --- | --- |
| `@raycast/api` | Raycast extension primitives |
| `@raycast/utils` | Higher-level Raycast utilities (`useFetch`, `useCachedPromise`) |

## License

[MIT](https://github.com/muhammadrizo-y/quick-accent/blob/main/LICENSE)
