# Android TV Remote

Control any **Google TV** or **Android TV** (Chromecast with Google TV, Google TV Streamer, Sony Bravia, Nvidia Shield, TCL, Hisense, Philips, Xiaomi) directly from Raycast — **no ADB or Developer Mode required** for daily control, with optional **Installed-App Scanning** via Wireless Debugging or Sony IP Control.

## Features

- **Instant Keyboard-First Remote (`<10ms`):** Native split-pane Raycast Command Center with a non-scrollable, theme-adaptive interactive remote map, `0ms` optimistic audio/playback feedback, and ergonomic one-handed keys (`WASD` / `HJKL` + `E` OK + `Q` Back + `G` Home + `Space` Play).
- **30-Second PIN Pairing:** Discovers TVs automatically over Bonjour (`_androidtvremote2._tcp` & `_googlecast._tcp`) with automatic subnet fallback when routers filter multicast, pairing via the standard 6-character TV PIN with SHA-256 certificate pinning.
- **Scan Installed TV Apps & Widescreen Launcher:** Browse vivid `16:9` widescreen app cards, scan the **exact apps installed on your TV** (with official app icons) via Wireless Debugging or Sony Bravia IP Control, and save favorite apps as 1-key **Raycast Quicklinks**.
- **YouTube Direct Launch & Lounge Queue:** Open any YouTube watch URL, Short, Live stream, playlist, or search query directly on your TV, or link via **YouTube Lounge** (`Auto-Link` or 12-digit TV Code, including SmartTube) for **Add to Queue**, **Play Next**, and exact timestamp playback without interrupting the current video.
- **Send Active Browser Tab to TV:** Hand off videos from **Dia, Brave, Google Chrome, Arc, Microsoft Edge, Safari**, or the **Raycast Browser Extension** straight to your TV at the current `<video>` timestamp while automatically pausing your Mac tab.
- **Smart Text & Password Paste:** Sync text into focused TV Gboard fields, jump straight to YouTube search results without using YouTube's on-screen `A–Z` grid, or paste passwords from 1Password / macOS Keychain.
- **Multi-Stage TV Wake Engine:** Wakes sleeping TVs via Wake-on-LAN Magic Packets, Google Cast HDMI-CEC (`<Image View On>`), and discrete Remote wakeup (`KEYCODE_WAKEUP`).
- **Menu Bar Companion & Rapid Global Hotkeys:** View Now Playing status from the macOS menu bar and bind global hotkeys (`Increase Volume`, `Decrease Volume`, `Toggle Mute`, `Toggle Play / Pause`, `Wake Android TV`, `Sleep Android TV`) backed by a `1000ms` burst-coalescing socket lease.
- **Raycast AI (`@android-tv-remote`):** Control your TV in natural language (for example, *"@android-tv-remote mute the Living Room TV"* or *"@android-tv-remote open Netflix"*).

## Getting Started

1. Run **Pair & Manage Android TVs** in Raycast.
2. Select your discovered Android TV / Google TV (or choose **Add Android TV by IP Address…** if your TV sits on an isolated VLAN).
3. Enter the **6-character hexadecimal PIN** displayed on your TV screen.
4. Open **Android TV Remote**, **Launch TV App**, or **YouTube TV Remote & Queue**.

## Remote Keyboard Shortcuts

| Action | One-Handed Key (`WASD` / `HJKL`) | Modifier / Arrow Alternative |
| :--- | :--- | :--- |
| **Move Up / Left / Down / Right** | `W` `A` `S` `D` *(or `K` `H` `J` `L`)* | `⌥↑` `⌥←` `⌥↓` `⌥→` |
| **Select / OK** | `E` / `F` / `Return (↵)` | `Return (↵)` |
| **Long-Press Context Menu** | — | `⌥ + Return` |
| **Back** | `Q` / `B` | `⌘ + [` |
| **Home Screen** | `G` | `⌘ + ⇧ + H` |
| **Play / Pause** | `Space` | — |
| **Rewind / Fast-Forward** | `,` / `.` | — |
| **Decrease / Increase Volume** | `-` / `=` | — |
| **Toggle Mute** | `M` | — |
| **Toggle Captions (CC)** | `C` | — |
| **Search Apps or Type on TV** | `/` | `⌘ + T` |
| **Paste Mac Clipboard to TV** | — | `⌘ + ⇧ + V` |
| **Send Active Browser Tab** | — | `⌘ + B` |

## Optional: Exact Browser Timestamp Handoff

To allow Raycast to read the current `<video>` playback timestamp and automatically pause your browser tab during **Send Browser Tab to TV**:

- **Dia / Brave / Chrome / Arc / Edge:** Menu bar → **View → Developer → Allow JavaScript from Apple Events**
- **Safari:** **Settings → Advanced → Show features for web developers**, then **Develop → Allow JavaScript from Apple Events**

## Enabling Reliable Wake-from-Standby on Your TV

Some TV manufacturers cut network power in deep eco-standby unless networked standby is enabled:

- **Google TV Streamer (Android 14):** *Settings → System → Power & Energy → Energy Mode → Optimized or Increased*
- **Sony Bravia:** *Settings → Network & Internet → Home network setup → Remote start → On*
- **TCL Google TV:** *Settings → System → Power & Energy → Quick Start → On*
- **Hisense / Philips:** *Settings → System → Power & Energy → Networked Standby → On*

## Troubleshooting (macOS Local Network Permission)

If macOS blocks local network connections (`EHOSTUNREACH` / `No route to host`), open **System Settings → Privacy & Security → Local Network** and ensure **Raycast** is toggled **On** *(if already On after a macOS update, toggle it Off and back On once)*.
