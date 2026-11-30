# ROM Launcher Changelog

## [Update] - {PR_MERGE_DATE}

### Added

- Automatic filtering of known BIOS, device ROMs, and firmware files during library scanning for supported platforms and emulator cores.
- Copy Full Path action with keyboard shortcuts for macOS and Windows.
- Dedicated placeholders distinguishing missing cover artwork from temporarily unavailable artwork.

**Note for existing users:** Run **Manage Libraries → Force Update Metadata** to apply the new system ROM filters to your existing libraries.

### Improved

- Redesigned game detail panel with adaptive card layouts.
- Light and Dark theme styling, contrast, typography, and spacing.
- Achievement completion progress, game points, and recent achievement badge presentation.
- Improved RetroAchievements game matching with shared Arcade database fallback.
- Improved achievement detail rendering using existing cached data.
- Cover artwork resolution with GitHub Raw fallback sources, request timeouts, and improved caching.
- Play Statistics layout, alignment, and date/time presentation.
- Game title sizing and handling of long game names.
- Conditional display of available game information.
- Updated dependencies and improved dependency security.
- Store screenshots and documentation.

### Fixed

- Windows Explorer opening an incorrect directory instead of selecting the ROM file.
- Achievement cards briefly appearing for games without available achievements.
- Cover artwork resolution and caching issues.

## [Initial Release] - 2026-06-25

- Initial release.
