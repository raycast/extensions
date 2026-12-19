# Snowpin for Raycast

Christmas on your whole Mac: falling snow, twinkling lights, Santa's sleigh, fireworks and snowmen over every app, including full-screen ones. Everything is set from one menu bar item.

## Use it

Run **Snowpin** once in Raycast. A ❄ countdown appears in your menu bar. Click it to set everything:

- **Snowpin is on/off**: one click for all effects
- **Snow**: 6 styles (classic, fluffy, crystal star, golden, blizzard, rainbow sparkle), intensity, speed, flake size, snow piling up on the Dock, frosty screen edges
- **Christmas lights** under the menu bar, 10 patterns
- **Santa** flies by on his own (rarely / sometimes / often) or on demand. **Click the sleigh to drop a gift, then click the gift** for a surprise: fireworks, confetti, golden snow, a blizzard, a snowman, a light party or a joke
- **Snowmen** standing on the Dock
- **Fireworks, confetti, surprise**, music-box **carols**, and fireworks at New Year midnight

The effects never get in your way. Clicks pass straight through to your apps, except on Santa and his gifts.

Hotkey-friendly commands: **Toggle Desktop Snow**, **Call Santa**, **Fireworks**. Set hotkeys in Raycast Settings → Extensions → Snowpin.

It uses about 1–2% CPU (Core Animation does the work on the GPU), and it comes back after a restart while Snowpin is on.

## Run it locally

```bash
cd raycast
npm install
npm run dev
```

## How it works

`overlay/SnowpinOverlay.swift` is a tiny native helper: one transparent, click-through window per display, drawn with Core Animation. The Raycast extension starts it, writes your settings to a JSON file and tells it to reload. The prebuilt universal binary lives in `assets/snowpin-overlay`. Rebuild it with:

```bash
npm run build:overlay   # needs Xcode Command Line Tools
```

If you download the repo as a ZIP instead of cloning it, macOS may block the unsigned helper. Rebuild it with the command above, or run `xattr -dr com.apple.quarantine assets/snowpin-overlay`.
