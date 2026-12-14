# Android TV Remote Changelog

## [Dedicated Media Remote, Live Keyboard Sync & Accurate Volume] - {PR_MERGE_DATE}

- Added a standalone **Android TV Media Remote** command and instant `⌘M` mode switcher featuring a frosted-glass iOS Control Center deck with live Now Playing telemetry, progress scrubber, floating transport controls, volume slider, and utility capsules
- Fixed Remote v2 proto3 volume decoding (`volumeLevel` / `volumeMax` / `volumeMuted`), eliminated idle Cast `100%` overwrites, replaced guessed step math with exact per-step tracking, and added multi-protocol `⌥1` / `⌥2` / `⌥3` volume presets (15% / 35% / 60%) across Wireless ADB, CastV2, and Remote v2
- Added smart media routing (`C` / `⌥C` Captions, `T` / `⌥T` Audio Track, `X` / `⌥X` Stop, `⌥[` / `⌥]` Previous / Next Track, and relative `±15s` Cast seek) with Cast `EDIT_TRACKS_INFO`, ADB caption fallback, and clear feedback for custom player apps
- Upgraded text entry with live debounced (`140ms`) IME keyboard sync, optional Auto Keyboard Mode (`⌘⇧A` + preference), Recent Typed Texts history (masked passwords excluded), and `⌘⌫` / `⌘⇧⌫` field editing controls
- Expanded one-handed navigation shortcuts with `R` Recents, `U` All Apps, `V` TV Search, `Z` Menu, and `⇧E` Long-Press OK

## [Initial Version] - 2026-12-06

- Interactive low-latency visual Android TV & Google TV Remote HUD (`WASD`, `HJKL`, and `Option + Arrow` controls)
- Zero-ADB 6-digit PIN pairing over Android TV Remote Protocol v2 (`_androidtvremote2._tcp`) with SHA-256 certificate pinning
- Curated 16:9 TV App Launcher with zero-ADB deep-link routing, CastV2 fallback, and Raycast Quicklink creation
- Direct YouTube URL, playlist, timestamp, clipboard, and search launching across Official YouTube and SmartTube
- Active browser tab handoff (Chrome, Arc, Brave, Edge, Safari, Firefox) at exact video playback timestamp
- Text submission and secure Mac clipboard paste into focused TV text fields
- Multi-stage TV Wake Engine (Wake-on-LAN, Google Cast HDMI-CEC wake, and discrete Remote wakeup)
- Menu Bar Now Playing player & multi-room TV switcher
- Rapid-burst coalesced global hotkeys (`Volume Up`, `Volume Down`, `Toggle Mute`, `Toggle Play / Pause`, `Wake`, `Sleep`)
- Raycast AI Tools (`@android-tv-remote`) for natural-language TV control
