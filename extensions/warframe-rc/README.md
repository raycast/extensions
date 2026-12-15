# Warframe

Browse the Warframe item database and live world state via [api.warframestat.us](https://api.warframestat.us), plus tradable listings on [warframe.market](https://warframe.market/).

## Commands

- **Search Items** — Find Warframes, weapons, mods, and more; open a detail view with stats, components, and drops. Tradable items link to warframe.market and can show live top orders.
- **Search Market** — Search the warframe.market tradable catalog, view top online buy/sell orders, and open listings
- **Fissures** — Active Void Fissures with Steel Path filtering
- **World State** — Sortie, Archon Hunt, invasions, and Cetus / Vallis / Cambion cycles
- **Unlock Path** — Search quests, quest-gated warframes/weapons/items, and other gated content; open an ordered checklist and save completion progress locally (shared across destinations; stamped with the Warframe update the graph was verified against). Experimental curated data — verify against the in-game Codex.

## Setup

No API keys are required. Set your game platform under the extension preferences (default: PC) so world-state and market orders match your account.

```bash
npm install
npm run dev
```

Then open Raycast and run any of the commands above.

Before publishing to the Raycast Store, set `"author"` in `package.json` to your [Raycast Store username](https://www.raycast.com/store).

## Store screenshots

Add at least three PNGs under `metadata/` (2000×1250, 16:10) before submitting:

1. Open **Capture Window** in Raycast and assign a hotkey.
2. Open each command in development mode.
3. Press the hotkey, enable **Save to Metadata**, and capture with a consistent wallpaper.

Recommended captures: Search Items results, Search Market / orders, Fissures or World State, and Unlock Path checklist.

## Build

```bash
npm run build
npm run lint
```
