# Tabby Changelog

## [Favorites and Recent Profiles] - {PR_MERGE_DATE}

- Added favorites, recent profiles, group search, refresh and configuration file actions.
- Improved configuration validation and error reporting without logging YAML content.
- Launch Tabby asynchronously so the command stays responsive.

## [Windows Support] - 2026-05-10

- Added Windows platform support
- Added preferences to override the Tabby executable and config paths
- Switched profile launching to `execFileSync` for safer argument handling

## [Initial Version] - 2026-01-19

- Added `Open Tabby Profile` command to open specific Tabby profiles
