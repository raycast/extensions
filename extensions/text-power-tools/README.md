# Text Power Tools for Raycast

A Raycast extension for advanced text manipulation, inspired by and ported from [qcz/vscode-text-power-tools](https://github.com/qcz/vscode-text-power-tools).

All operations have been consolidated into **59 orthogonal commands** (68 total entry points: 9 grouped browsers + 59 flat top-level commands, 52 of which accept Raycast inline arguments and 7 zero-argument commands that run in instant `no-view` mode).

See [COMMANDS.md](./COMMANDS.md) for the original VS Code command catalog.

## Grouped Entry Points

- **Text Power Tools** (`index`) — Browse, search, preview, chain, and run all 59 commands.
- **Filter & Extract Lines** (`filter-lines`) — Grep/filter by string or regex (replace/copy/cut), extract with regex replacements, count occurrences, clear history.
- **Change Case & Transform** (`change-case`) — Case conversions (`camelCase`, `PascalCase`, `snake_case`, `dash-case`, `CONSTANT_CASE`, `dot.case`, `Title Case`, `Sentence case`, `SpOnGe cAsE`, `sWAP cASE`), separate words, trim, pad/affix, format as table, join/split, repeat, Unicode normalize, reverse (grapheme-safe), latinize, slugify.
- **Sort Lines** (`sort-lines`) — Sort case-sensitively, by column, length, word/grapheme count, last word, semver, IP/CIDR, decimal, hex, shuffle, or reverse.
- **Encode, Decode & Convert** (`encode-decode`) — URL, HTML/XML entities, JSON escape/string, Unicode escapes, Base64, decimal/hex (with `O(1)` 8/16/32/64-bit BigInt arithmetic), increment/decrement, and commaize/format numbers.
- **Generate Fake Data** (`generate-fake-data`) — Random items, decimal/hex/real ranges, character strings, UUIDs, IPv4/IPv6, WGS84 coordinates (global + Africa, Asia, Europe, North/South America), Lorem Ipsum, and localized names.
- **Insert Numbers, Dates & Sequences** (`insert-data`) — Dates/timestamps, decimal/hex/Roman sequences, line numbers, letters, Greek letters, NATO phonetic, months, and days.
- **Remove & Clean Text** (`remove-clean`) — Whitespace, newlines, duplicates, unique-only, random sampling, empty/blank lines, control chars, and ANSI escape codes.
- **Text Slots & Spread Paste** (`text-slots`) — Persistent text slots (1–5) and spread-paste from clipboard.

## Features

- Automatically uses **Selected Text** (falling back to **Clipboard**), or switch to **Custom Input** (`⌘E`).
- **Direct Command Action** preference: choose whether flat parametric commands open the result preview (`preview`) or paste immediately (`paste`, preserving cut lines on clipboard).
- **Zero-argument instant commands**: `no-view` flat commands (`Reverse text`, `Slugify`, `Latinize`, `Shuffle lines`, `Reverse lines`, `Convert lines to JSON strings`, `Clear filter & extract history`) run immediately without flashing a Raycast window.
- **Syntax highlighting & stats** in Result View with auto-detection, manual `⌘L` override, and commaized input/output line & character counts.
- **Chain transformations**: press `⌘⇧U` on any result to load the output directly back as the next input.
- **Change Parameters** (`⌘E`) on Result View to tweak parameters without restarting.
- **Live Preview** (`⌘P`) inside the grouped command browsers.
- **History & Text Slots** persisted with Raycast `LocalStorage`.
- **Tree-shaken per-command bundles**: each flat `src/cmd-*.tsx` imports only its own domain registry module.

## Development

```bash
npm install
npm run generate:flat   # regenerate src/cmd-*.tsx & package.json commands
npm run typecheck
npm test
npm run build
npm run dev
```
