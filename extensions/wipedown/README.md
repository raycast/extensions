# Wipedown

Lock your keyboard and trackpad so you can clean your Mac without setting off every shortcut known to mankind, and turn the clean into a small game while you're at it.

![Greenhouse theme](media/greenhouse.png)

## What it does

- **Locks everything.** Keys, media keys (volume, brightness, play), clicks, pointer movement, scrolling and gestures. A lock only, so the keyboard and trackpad are fully back the moment it ends.
- **Shows what you've wiped.** A live map of the keyboard fills in as you press each key, and a trackpad grid fills in as you sweep across it. Missed keys stay outlined, so you can see the spots you skipped.
- **Unlocks safely.** Hold **left ⌘ + right ⌘** together for 2 seconds, with no other key down. A cloth sweeping the bottom row also presses the space bar, so it won't unlock by accident. The lock also ends by itself when the timer runs out.
- **Change worlds mid-clean.** Hold **left ⌥ + right ⌥** for under a second to jump to another theme, live.
- **Can't trap you.** A separate watchdog thread ends the lock 5 seconds after the timer, whatever else happens. Quitting the process (`kill`) unlocks cleanly too.

## The game

- **Coverage:** `59/77 keys watered`, live.
- **Combos:** wipe new keys in quick succession for a combo counter.
- **Row clears:** a banner when a whole row is done.
- **Full sweep:** wipe every key and the clock stops. Beat your best time and you get confetti.
- **Grade + XP:** each clean ends with a grade (S to D) and XP. XP adds up to levels, from *Dust Bunny* to *Keeper of the Clean Keys*.
- **16 achievements:** for example *Fn Finder* (everyone forgets the fn key), *Speedrunner*, *World Tour* and *Night Owl*.
- **Fair by design:** streaks count weeks, not days, so a missed day costs nothing. Nothing nags, and nothing pulls you back with fake urgency. 

## Themes

Same game, different world. The keyboard, the timer and the score never change; the world around them does. **Surprise Me** (the default) picks a new one every clean, and holding both ⌥ during a clean jumps to a world you haven't seen yet.

| | |
|---|---|
| ![](media/greenhouse.png) **Greenhouse.** Wiped keys sprout; the vines climb as you clean. | ![](media/neon.png) **Neon Night.** Every key lights a window; a billboard keeps score. |
| ![](media/deepsea.png) **Deep Sea.** Rinsed keys send bubbles up. Please don't tap the glass. | ![](media/cosmos.png) **Cosmos.** Each key becomes a star, joined in the order you wiped. |
| ![](media/museum.png) **Museum.** Gold polish, velvet ropes, and a wall label for your keyboard. | ![](media/crime.png) **Crime Scene.** Every key dusted for prints. The crumb did it. |

## Commands

| Command | |
|---|---|
| **Start Wipedown** | Lock the keyboard and trackpad and start the game. Optional arguments: seconds (`90`, `2m`) and theme. |
| **Browse Themes** | Flip through every world live, full screen, with ← and →. Type to try it. Nothing is locked; Esc closes. |
| **Wipedown** | Everything else: Keyboard Only (click Done), Trackpad Only (Esc), Black Out Screen, Dust Check, your level, achievements, and a history with a map of the keys you missed. |

Plus an AI tool: "@wipedown lock my keyboard for a minute". Tip: give **Start Wipedown** a hotkey in Raycast's settings.

## Setup

1. **Accessibility:** System Settings → Privacy & Security → Accessibility → turn on **Raycast**. The extension opens this page for you if it's needed.
2. **Command Line Tools:** the engine is a small Swift program that is **compiled on your Mac on first run** (about 20 seconds, once). No prebuilt binary is shipped, and the full source is in [`assets/wipedown.swift`](assets/wipedown.swift). If the tools are missing, run `xcode-select --install` once.

## Limits

- The **power / Touch ID button** and the **lid** are hardware and can't be blocked. Avoid pressing Touch ID while you clean.
- Media and function keys are detected for the coverage map on Apple laptop keyboards. Other keyboards still lock fully, but their extra keys may not appear on the map.
- The trackpad grid is approximate: it's rebuilt from pointer movement, which macOS accelerates.
- The unlock chord doesn't authenticate. Use the macOS lock screen when privacy matters.

## How it works

The engine installs a `CGEventTap` at the HID level that swallows input events and watches them for the unlock chord and the coverage map. It draws full-screen overlay windows on every display, holds a display-sleep assertion while running, and appends one JSON line per clean to `history.jsonl` in the extension's support folder. Everything stays on your Mac: no network, no analytics.

## Develop

```sh
npm install
npm run dev                                   # loads into Raycast
swiftc -O -swift-version 5 assets/wipedown.swift -o /tmp/wipedown
/tmp/wipedown --preview /tmp/frame.png --theme cosmos   # render a frame without locking anything
```
