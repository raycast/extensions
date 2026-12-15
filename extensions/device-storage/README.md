# Device Storage

Inspect what is taking up space on your drive right inside Raycast—featuring a visual segmented storage bar, category breakdown, quick folder actions, and a live Root Search widget.

## Features

- **Visual Segmented Storage Bar**: Displays your drive usage (`Used of Total`) with a theme-aware color-coded bar and legend.
- **Selection-Synced Highlighting**: Moving through categories highlights the corresponding segment on the bar and updates the metadata panel with size, share of drive, and folder locations.
- **Quick Actions**: Reveal or open category folders in Finder / File Explorer, jump directly to System Storage Settings, or copy a storage summary to your clipboard.
- **Fast Loading with Background Refresh**: Opens immediately with live volume metrics and cached category sizes, then refreshes stale data in the background.
- **Cross-Platform**: Built for **macOS** (APFS container & purgeable space aware) and **Windows** (`NTFS` / system drive).

## Root Search Widget

1. Open Raycast and run the **Manage Widgets** command.
2. Select **Device Storage** to pin it to Root Search.
3. View overall drive usage alongside your top storage categories at a glance, or click any item to open **Show Device Storage** or reveal its folder.

## Preferences

| Preference | Scope | Description | Default |
| :--- | :--- | :--- | :--- |
| **Storage Units** | Extension | Choose `Auto` (`GB` on macOS, `GiB` on Windows), `Decimal (GB)`, or `Binary (GiB)` | `Auto` |
| **Category Cache Duration** | Extension | How long cached category sizes are reused before refreshing (`5m`, `15m`, `30m`, `1h`) | `15 Minutes` |
| **Gauge Style** | Widget | Display Root Search widget gauges as `Ring` or `Dial` | `Ring` |

## Keyboard Shortcuts

- `Enter`: Open System Storage Settings (on Drive) or Reveal in Finder / File Explorer (on Category)
- `⌘ R` / `Ctrl R`: Refresh storage data
- `⌘ O` / `Ctrl O`: Open System Storage Settings
- `⌘ ⇧ F` / `Ctrl Shift F`: Open root drive (on Drive)
- `⌘ C` / `Ctrl C`: Copy storage summary or category size
