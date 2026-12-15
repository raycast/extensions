# SomaFM for Raycast Changelog

## [SomaFM Widgets] - {PR_MERGE_DATE}

- Play recent or favorite stations from Root Search.
- Choose stations by number in the Favorites widget. A red Stop icon marks the station playing in background VLC.
- See the current song and station artwork, open song history, and stop background VLC playback.

## [Playback Controls] - 2026-12-02

### Added

- Menu bar shows the playing station and current song, with a Stop item (⌘S)
- Stop SomaFM Playback command, which you can bind to a hotkey (for stations playing in the background in VLC)
- Stop Playback action (⌘⇧S) in Browse Stations
- Menu bar lists recently played stations when you have no favorites

### Fixed

- Playing a station now stops the one already playing, instead of stacking up hidden VLC players
- Menu bar no longer flashes while it refreshes

## [Security Fix] - 2026-03-17

- Bump lodash/lodash-es to fix prototype pollution vulnerability (CVE-2025-13465)

## [Fixes] - 2026-03-03

### Fixed

- Fixed player launch flow to avoid false failure on successful app launch.
- Suppressed error toasts during silent station auto-refresh.
- Fixed Menu Bar fallback action to open `browse-stations`.
- Fixed grouped-view keyboard shortcut indexing consistency.

## [Initial Version] - 2025-07-02

### Added

- Browse 40+ SomaFM radio stations in Grid or List view
- Smart media player detection (IINA, VLC, Music.app)
- Real-time search across station names, genres, and descriptions
- Favorites system with persistent storage
- Recently played tracking (last 5 stations)
- Now playing information with 30-second auto-refresh
- Menu bar extension for instant access to favorites
- Genre grouping with support for pipe-separated genres
- Sort by name or listener count
- Keyboard shortcuts (1-9 for quick play, ⌘+D for favorites)
- PLS playlist file parsing for direct stream URLs
- View toggle between Grid and List modes
- Clear recently played history option
