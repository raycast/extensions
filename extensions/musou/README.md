# Musou

![Musou Work Focus turning everything outside your active Mac window pure OLED black](media/showcase-macbook-after.webp)

Control [Musou for Mac][musou-site] directly from Raycast to turn everything outside your active window, a pinned reference pair, or a playing video into pure `#000000` black.

Musou is a lightweight native Swift and 120 Hz Metal Mac app built and Apple-notarized by Ilveri LLC. Instead of lowering system brightness, forcing macOS Full Screen Spaces, or disconnecting external monitors, it masks unused desktop clutter and idle screens cleanly and restores everything the moment you move your mouse.

![Musou video isolation keeping only your playing video lit while turning tabs, sidebar, Dock, and menu bar pure black](media/main-hero-share.png)

## Requirements

- **macOS 14.2 or later** on Apple silicon (M1 or newer)
- **Musou for Mac 1.4.2+** installed in `/Applications/Musou.app` (live display toggles and `oledctl status --json` require 1.4.1+; earlier 1.x builds fall back gracefully)
- Enable **Allow URL automation** once in **Musou Settings > More > Automation** so Raycast can trigger modes, displays, shaders, pinning, blackout, and wake via native `musou://` URLs

Download the Apple-notarized build and view current details at [musouapp.com][musou-site]. First-launch and permission details are documented at [musouapp.com/install][musou-install].

## Commands

- **Control Musou**: Live dashboard showing active mode, Rested today time, connected display toggles (`toggle-display-1..4`), quick blackout/video/browser-bar controls, shade levels, wake shaders, and pause timers.
- **Toggle Work Focus**: Turn everything outside your active window pure black inside your current Space.
- **Follow the Mouse**: Reveal whichever window you click or hover over while keeping the rest of your displays pure black.
- **Black Out Screens**: Immediately drop all covered Mac displays to pure `#000000` black.
- **Toggle Pin Active Window**: Keep your current window lit beside your active work during Work Focus.
- **Enable Video Mode**: Black out browser clutter and sidebars around your playing video.
- **Wake Screens**: Instantly restore your desktop and lift any active Musou blackout.
- **Send Agent Alert**: Send a local `oledctl` alert so an AI agent or script can gently wake Musou.
- **Open Musou Settings**: Open Musou preferences to configure displays, effects, shortcuts, and alerts.

## Agent Alert Example (`oledctl`)

Musou bundles a local CLI helper at `/Applications/Musou.app/Contents/MacOS/oledctl` with zero cloud calls and zero token overhead. In addition to the **Send Agent Alert** Raycast command, you can trigger local alerts or inspect live JSON state directly from shell scripts, Raycast Quicklinks, or AI coding lifecycle hooks:

```bash
"/Applications/Musou.app/Contents/MacOS/oledctl" news "Build finished"
"/Applications/Musou.app/Contents/MacOS/oledctl" status --json
```

For Claude Code `Stop` hooks, Musou also supports:

```bash
"/Applications/Musou.app/Contents/MacOS/oledctl" claude stop
```

Enable agent alerts in **Musou Settings > Alerts** to choose whether incoming alerts reveal only the alerting app or lift blackout across your desk.

[musou-site]: https://musouapp.com/?ref=raycast
[musou-install]: https://musouapp.com/install?ref=raycast
