# Radarr Changelog

## [AI Extension] - {PR_MERGE_DATE}

### Added

- AI Extension: mention `@radarr` in Raycast AI to browse the library, look up and add movies, check the download queue, upcoming releases, missing movies and instance health
- Adding a movie through AI asks for confirmation and reuses the quality profile, monitoring and search options remembered by the Search Movies command

### Changed

- Updated `@raycast/api`, `@raycast/utils`, ESLint, Prettier and TypeScript (6.0) to the latest versions supported by Raycast
- Removed security overrides that are no longer needed

## [Windows Support] - 2026-08-20

### Added

- Windows support: the extension is now available on both macOS and Windows

### Changed

- Extension preferences are now opened through the Raycast API instead of a `raycast://` deeplink, so the action works on every platform
- Upgraded to `@raycast/api` v2 and updated the remaining dependencies to their latest versions
- Refreshed the transitive security overrides

## [Update] - 2026-03-04

### Added

- Settings for "Monitor This Movie", "Search Immediately" and "Default Quality Profile" are remembered

## [Update] - 2025-11-03

### Changed

- Reorganized codebase to lib structure for better maintainability
- Improved Instance Status command with health checks display (errors/warnings)
- Updated dependencies to latest versions

### Removed

- Removed duplicate system-status command

## [1.0.1] - 2025-08-26

### Fixed

- Fixed TypeError when API data is undefined in search-movies command

## [Initial Version] - 2025-08-14

### Added

- **Search Movies** - Search TMDB and add movies to Radarr with configurable quality profiles and root folders
- **Movie Library** - Browse existing movie collection with grid view, detailed information, and management actions
- **Missing Movies** - View wanted/missing movies with availability status and search capabilities
- **Unmonitored Movies** - Manage movies that are not being actively monitored
- **Upcoming Releases** - Calendar view of movies scheduled for release in the next 2 months
- **Download Queue** - Real-time monitoring of active downloads with progress tracking and management actions
- **Instance Status** - Monitor connection status and health of multiple Radarr instances
- **System Status** - Background health checks with notifications (no-view command)

### Multi-Instance Support

- Configure primary and optional secondary Radarr instances
- Preference-based default instance selection
- Temporary instance switching within commands via action panels
- Connection status monitoring for all configured instances

### User Experience

- Real-time search with debounced API calls (500ms delay)
- Rich detail views with movie posters and comprehensive metadata
- Context-aware action panels with relevant operations per command
- Graceful error handling with user-friendly toast notifications
- Auto-refresh functionality for active operations (download queue)
- Intelligent caching for optimal performance

### Technical Features

- Full Radarr V3 API integration with X-Api-Key authentication
- TypeScript implementation with strict typing
- Reusable API hooks with comprehensive error handling
- Multi-instance configuration management
- Proper loading states and empty view handling
- Memory-efficient background operations

### Configuration Options

- Primary instance: name, URL, and API key configuration
- Secondary instance: optional additional Radarr instance
- Active instance selection for default behavior
- Extensible preference system for future enhancements
