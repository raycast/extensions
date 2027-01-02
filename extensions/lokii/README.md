# Lokii for Raycast

Search local disks, external drives, and network shares in milliseconds directly from Raycast, powered by Lokii's memory-mapped index.

## Requirements

This extension connects directly to the running **Lokii** macOS app via its local Unix domain socket (`~/.config/lokii/query.sock`).

Install Lokii via Homebrew:

```bash
brew install --cask huangy7/tap/lokii
```

Or download the latest release from [GitHub Releases](https://github.com/huangy7/lokii/releases/latest).

If Lokii is installed but not running, the extension lets you launch it silently in the background right from Raycast.

## Commands

- **Search Files**: Real-time file search with Lokii's memory index, file-type dropdown filtering, cursor pagination, Quick Look (`Cmd + Y`), optional metadata detail panel (`Cmd + Shift + D`), recent searches, quick filters, and direct handoff to Lokii (`Cmd + Shift + L`).
- **Open in Lokii**: Open Lokii's Standard Window or Floating Search Bar directly with an optional search query. Works great as a Raycast Fallback Command.

## Search Syntax

You can use Lokii's full query syntax inside **Search Files**:

| Example | Description |
| :--- | :--- |
| `report` / `bg` | Substring, fuzzy, Chinese pinyin (initials/full), and CJK Traditional/Simplified matching |
| `ext:pdf,md` | Filter by one or more file extensions |
| `type:code` | Filter by category (`doc`, `code`, `image`, `media`, `archive`, `folder`) |
| `size:>100m` | Filter by file size (`size:10m..500m`, automatically sorted largest first) |
| `mtime:<7d` | Filter by modification time (`mtime:2026-01..2026-06`, `mtime:today`) |
| `in:Downloads` | Scope results to a directory |
| `foo \| bar` | Union query across multiple branches |
| `!backup` | Exclude matching files or folders |
| `/^IMG_\d+\.png$/` | Inline regular expression |

## Privacy

All queries run locally against Lokii's Unix domain socket on your Mac. The extension makes no network requests, collects no telemetry, and never reads file contents when previewing metadata.
