# Magpie Quotas — Raycast Widget

A minimal [Raycast Widget](https://developers.raycast.com/api-reference/widget) that displays the quota and balance of your connected [Magpie](https://usemagpie.ai) providers directly in Raycast Root Search.

## Features

- **Minimal ring gauges (`Widget.Gauges`)**: displays only each connected provider's icon, name, and reading — no clutter.
- **Plans & Pay-as-you-go**:
  - **Subscription / quota plans**: shows percentage with a ring gauge and status colors (`> 30%` remaining green, `10%–30%` orange, `≤ 10%` red).
  - **Pay-as-you-go providers**: displays the balance directly using Magpie's own currency/unit format (e.g., `¥5.60`, `$12.34`), highlighting `≤ 0` balances in red.
- **Remaining or Used mode**: switch percentage display between **Remaining (%)** and **Used (%)** in the widget settings.
- **Local-only reads (zero upstream requests)**: reads Magpie's local files (`~/.cache/magpie/providers-state.json`, `~/.config/magpie/providers.json`, `~/.config/magpie/quotas.json`) without calling upstream provider APIs or triggering extra quota polls.
- **Auto-discovery & multi-account merging**: automatically tracks enabled & ready providers and merges multiple accounts under the same provider into one gauge (preferring the active account).
- **Live & background refresh**: watches local Magpie files while visible, plus a `1m` background refresh interval when hidden.
- **Cross-platform**: works on both Windows and macOS.

## Requirements

- [Raycast](https://www.raycast.com/) with Widget support (`@raycast/api >= 2.16.0`)
- [Magpie](https://usemagpie.ai) installed with at least one connected provider
- Node.js & npm

## Installation

Clone the repository and install dependencies:

```bash
git clone https://github.com/sayid233/magpie-quota-widget.git
cd magpie-quota-widget
npm install
```

Load the extension into Raycast using either method:

- **Development mode** (recommended for first-time setup):
  ```bash
  npm run dev
  ```
- **Production build**:
  ```bash
  npm run build
  ```
  Or run **Import Extension** inside Raycast and select the `magpie-quota-widget` directory.

## Usage

### 1. Add the widget to Root Search

1. Open Raycast and run **Manage Widgets** (or open **Settings → Extensions → Magpie Quotas**).
2. Find **Magpie Quotas** and press `Enter` to add it to the top widget row of Root Search.

### 2. Switch between Remaining (%) and Used (%)

1. In Raycast Root Search (with an empty search bar), select the **Magpie Quotas** widget card.
2. Press `Ctrl + K` on Windows (`⌘ + K` on macOS) and choose **Configure Widget** (or configure it inside **Manage Widgets** / **Settings → Extensions**).
3. Change **Percentage Display Mode** to:
   - **Remaining (%)** *(default)* — shows remaining quota percentage.
   - **Used (%)** — shows used quota percentage.

Pay-as-you-go providers always display their balance in Magpie's native unit.

### 3. Resize, reorder, and paginate

Up to **12 connected providers** are supported:

| Card width | Providers per page | Max viewable (up to 4 pages) |
| --- | --- | --- |
| Quarter width | 1 | 4 |
| Third width | 2 | 8 |
| Half width | 3 | 12 |
| Two-thirds / Three-quarters / Full width | 4 | 12 |

- **Resize** *(when 2 or 3 widgets share the top row)*: select the card in Root Search and press `Ctrl +` / `Ctrl -` (`⌘ +` / `⌘ -` on macOS), or drag the divider between two widget cards.
- **Reorder**: drag a card left or right in Root Search, or use **Move Left / Move Right** in `Ctrl + K` (`⌘ + K`).
- **Page through more providers**: select the card and press `Ctrl + Shift + ↑` / `Ctrl + Shift + ↓` (`⌘ + ⇧ + ↑` / `⌘ + ⇧ + ↓` on macOS).

### 4. Card actions

Press `Ctrl + K` (`⌘ + K` on macOS) on the widget card for quick actions:

- **Refresh Quotas** *(primary action / `Enter`)* — immediately re-reads Magpie's local files.
- **Open Magpie** — opens the Magpie desktop app.

## Privacy

This extension is strictly read-only against local Magpie files on your machine (`~/.config/magpie/` and `~/.cache/magpie/`). It never reads API keys/tokens, never contacts model providers, and never sends telemetry.

## License

MIT
