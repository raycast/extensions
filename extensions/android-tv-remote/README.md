# Android TV Remote

Control any **Google TV** or **Android TV** (Chromecast with Google TV, Google TV Streamer, Sony Bravia, Nvidia Shield, TCL, Hisense, Philips, Xiaomi) directly from Raycast — **no ADB or Developer Mode required** for daily control, with optional **Installed-App Scanning** via Wireless Debugging or Sony IP Control.

## Features

- **Instant Keyboard-First Remote (`<10ms`):** Native split-pane Raycast Command Center with a non-scrollable, theme-adaptive interactive remote map, live audio/playback telemetry, and ergonomic one-handed keys (`WASD` / `HJKL` + `E` OK + `Q` Back + `H` Home + `O` Settings + `P` Power + `Space` Play + `R` Recents + `U` All Apps).
- **Dedicated Media Remote (`⌘M` or Standalone Command):** Switch cleanly to the **Media Control Deck** HUD (`Android TV Media Remote`) with live Now Playing title, progress bar, `-15s`/`+15s` relative seek (`J` / `L` / `,` / `.`), track skip (`<` / `>`), captions (`C`), audio tracks (`T`), stop (`X`), and `⌥1`/`⌥2`/`⌥3` volume presets (15% / 35% / 60%).
- **30-Second PIN Pairing:** Discovers TVs automatically over Bonjour (`_androidtvremote2._tcp` & `_googlecast._tcp`) with automatic subnet fallback when routers filter multicast, pairing via the standard 6-character TV PIN with SHA-256 certificate pinning.
- **Scan Installed TV Apps & Widescreen Launcher:** Browse vivid `16:9` widescreen app cards, scan the **exact apps installed on your TV** via Wireless Debugging or Sony Bravia IP Control, and save favorite apps as 1-key **Raycast Quicklinks**.
- **YouTube Direct Launch, Timestamps & Search:** Open any YouTube watch URL, Short, Live stream, playlist, clipboard link, or search query directly on Official YouTube or SmartTube — including custom timestamp playback.
- **Send Active Browser Tab to TV:** Hand off videos from **Dia, Brave, Google Chrome, Arc, Microsoft Edge, Safari**, or the **Raycast Browser Extension** straight to your TV at the current `<video>` timestamp while automatically pausing your Mac tab.
- **Live IME Typing, Auto Keyboard Mode & Password Paste:** Mirror keystrokes live into focused TV Gboard fields, toggle **Auto Keyboard Mode** (`⌘⇧A` or extension preference) to open Typing Mode automatically when the TV keyboard appears, reuse Recent Typed Texts, clear fields (`⌘⇧⌫`), or paste passwords securely without saving to history.
- **Multi-Stage TV Wake Engine:** Wakes sleeping TVs via Wake-on-LAN Magic Packets, Google Cast HDMI-CEC (`<Image View On>`), and discrete Remote wakeup (`KEYCODE_WAKEUP`).
- **Menu Bar Companion & Rapid Global Hotkeys:** View Now Playing status from the macOS menu bar and bind global hotkeys (`Increase Volume`, `Decrease Volume`, `Toggle Mute`, `Toggle Play / Pause`, `Wake Android TV`, `Sleep Android TV`) backed by a `1000ms` burst-coalescing socket lease.
- **Raycast AI (`@android-tv-remote`):** Control your TV in natural language (for example, _"@android-tv-remote mute the Living Room TV"_ or _"@android-tv-remote open Netflix"_).

## Getting Started

1. Run **Pair & Manage Android TVs** in Raycast.
2. Select your discovered Android TV / Google TV (or choose **Add Android TV by IP Address…** if your TV sits on an isolated VLAN).
3. Enter the **6-character hexadecimal PIN** displayed on your TV screen.
4. Open **Android TV Remote**, **Launch TV App**, or **Play or Search YouTube on TV**.

## Remote Keyboard Shortcuts

| Action                               | One-Handed Key (`WASD` / `HJKL`)                    | Modifier / Arrow Alternative |
| :----------------------------------- | :-------------------------------------------------- | :--------------------------- |
| **Move Up / Left / Down / Right**    | `W` `A` `S` `D` _(or `K` `H` `J` `L`)_              | `⌥↑` `⌥←` `⌥↓` `⌥→`          |
| **Select / OK**                      | `E` / `F` / `Return (↵)`                            | `Return (↵)`                 |
| **Long-Press Context Menu**          | `⇧ + E`                                             | `⌥ + Return`                 |
| **Back**                             | `Q` / `B`                                           | `⌘ + [`                      |
| **Home Screen**                      | `H` _(or `G` in `HJKL`)_                            | `⌘ + ⇧ + H`                  |
| **Recents / All Apps / Search**      | `R` Recents • `U` All Apps • `V` Search • `Z` Menu  | —                            |
| **Toggle Media Deck / D-Pad Mode**   | —                                                   | `⌘ + M`                      |
| **Play / Pause**                     | `Space` _(or `K` in Media Deck)_                    | —                            |
| **Seek -15s / +15s (or RW / FF)**    | `,` / `.` _(or `J` / `L`, `A` / `D` in Media Deck)_ | —                            |
| **Previous / Next Track**            | `<` / `>` _(or `W` / `S` in Media Deck)_            | `⌥ + [` / `⌥ + ]`            |
| **Stop Playback**                    | `X`                                                 | `⌥ + X`                      |
| **Toggle Captions / Audio Track**    | `C` Captions • `T` Audio Track                      | `⌥ + C` / `⌥ + T`            |
| **Decrease / Increase Volume**       | `-` / `=` _(or `[` / `]`)_                          | —                            |
| **Volume Presets (15% / 35% / 60%)** | —                                                   | `⌥ + 1`, `⌥ + 2`, `⌥ + 3`    |
| **Toggle Mute**                      | `M`                                                 | —                            |
| **HDMI Input Switcher**              | `I` _(or `1`–`4` for HDMI 1–4)_                     | `⌥ + I`                      |
| **TV Quick Settings & Inputs**       | `O` / `⇧ + H`                                       | `⌥ + S` / `⌥ + H`            |
| **Sleep / Wake Power**               | `P`                                                 | `⌥ + P`                      |
| **Search Apps or Type on TV**        | `/`                                                 | `⌘ + T`                      |
| **Toggle Auto Keyboard Mode**        | —                                                   | `⌘ + ⇧ + A`                  |
| **Backspace / Clear TV Field**       | —                                                   | `⌘ + ⌫` / `⌘ + ⇧ + ⌫`        |
| **Paste Mac Clipboard to TV**        | —                                                   | `⌘ + ⇧ + V`                  |
| **Send Active Browser Tab**          | —                                                   | `⌘ + B`                      |

## Optional: Exact Browser Timestamp Handoff

To allow Raycast to read the current `<video>` playback timestamp and automatically pause your browser tab during **Send Browser Tab to TV**:

- **Dia / Brave / Chrome / Arc / Edge:** Menu bar → **View → Developer → Allow JavaScript from Apple Events**
- **Safari:** **Settings → Advanced → Show features for web developers**, then **Develop → Allow JavaScript from Apple Events**

## Enabling Reliable Wake-from-Standby on Your TV

Some TV manufacturers cut network power in deep eco-standby unless networked standby is enabled:

- **Google TV Streamer (Android 14):** _Settings → System → Power & Energy → Energy Mode → Optimized or Increased_
- **Sony Bravia:** _Settings → Network & Internet → Home network setup → Remote start → On_
- **TCL Google TV:** _Settings → System → Power & Energy → Quick Start → On_
- **Hisense / Philips:** _Settings → System → Power & Energy → Networked Standby → On_

## Troubleshooting (macOS Local Network Permission)

If macOS blocks local network connections (`EHOSTUNREACH` / `No route to host`), open **System Settings → Privacy & Security → Local Network** and ensure **Raycast** is toggled **On** _(if already On after a macOS update, toggle it Off and back On once)_.
