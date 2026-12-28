# Twingate Changelog

## [Fix Out of Memory Crashes] - {PR_MERGE_DATE}

- Show at most 100 resources at a time in Search Resources; search still covers all resources
- Stop loading resources when the API returns a page cursor that does not advance
- Wait and continue when the Twingate API rate limit is reached, so large networks finish loading

## [Initial Release] - 2025-08-11

- **Search Resources**: Browse and search all Twingate resources with multi-term support
- **Recent Resources**: Track and quickly access recently used resources
- **Favorites System**: Mark frequently used resources as favorites with priority sorting
- **One-Click Access**: Open resources directly in your browser
- **Copy Actions**: Copy URLs, addresses, aliases, and resource names
- **Smart Sorting**: Favorites-first sorting in search, chronological in recent
- **Debug Mode**: Comprehensive logging and debugging tools with export functionality
- **Customizable Shortcuts**: Personalize all keyboard shortcuts
- **Cache Management**: Intelligent caching with hit/miss tracking
- **API Monitoring**: Request/response logging with performance metrics 