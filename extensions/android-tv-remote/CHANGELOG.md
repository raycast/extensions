# Android TV Remote Changelog

## [Initial Version] - {PR_MERGE_DATE}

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
