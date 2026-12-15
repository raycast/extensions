# Warframe (`warframe-rc`)

Raycast extension for browsing the Warframe database and live world state via [api.warframestat.us](https://api.warframestat.us), plus tradable listings on [warframe.market](https://warframe.market/).

## Commands

- **Search Items** — Find Warframes, weapons, mods, and more; open a detail view with stats, components, and drops. Tradable items link to warframe.market and can show live top orders.
- **Search Market** — Search the warframe.market tradable catalog, view top online buy/sell orders, and open listings
- **Fissures** — Active Void Fissures with Steel Path filtering
- **World State** — Sortie, Archon Hunt, invasions, and Cetus / Vallis / Cambion cycles
- **Unlock Path** — Search quests, quest-gated warframes/weapons/items, and other gated content; open an ordered checklist and save completion progress locally (shared across destinations; stamped with the Warframe update the graph was verified against)

## Setup

```bash
npm install
npm run dev
```

Then open Raycast and run any of the commands above. Set your game platform under the extension preferences (default: PC).

Before publishing to the Raycast Store, set `"author"` in `package.json` to your [Raycast Store username](https://www.raycast.com/store).

## Build

```bash
npm run build
npm run lint
```
