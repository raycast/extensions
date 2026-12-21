# Addy Changelog

## [Explain send-from] - {PR_MERGE_DATE}

### Added

- The send-from command now explains how Addy's send-from addresses work and previews the address as you type

### Fixed

- Selected text now prefills the recipient in the send-from command
- Inactive aliases are no longer offered as senders
## [Copy and paste flow] - 2026-12-21

### Added

- "Paste to Active App" action to type an alias straight into the app you were using
- "Close Window After Copying" preference to keep the window open after copying

### Changed

- Copying an alias closes the Raycast window and shows the address in the confirmation
- New alias descriptions default to the website hostname instead of the page title
- Editing an alias returns to the alias list

## [API error recovery] - 2026-12-21

### Improved

- Server error messages are now shown instead of generic ones
- Failed requests offer "Open Extension Preferences" / "Create API Key" recovery actions
- Create Alias shows an error state instead of loading forever

### Fixed

- Create Alias no longer gets stuck on "Loading your preferences…" when a request fails or the browser context is empty

## [Edit alias from name] - 2026-12-21

### Added
- Edit an alias's From Name (shown when sending or replying from the alias)

## [Pin and unpin aliases] - 2026-12-20

### Added

- Pin and unpin aliases from the list
- Pinned aliases appear in their own section at the top

## [Restore deleted aliases] - 2026-12-20

### Added
- Restore deleted aliases directly from the list

## [Deleted Aliases & Filter Sections] - 2026-12-16

### Added
- deleted aliases are now visible under a Deleted filter and can be copied/edited

## [Fix recipients on create] - 2026-12-16

### Fixed

- Recipients selected in Create Alias are now saved with the alias.

## [Search Sender by Description] - 2026-12-16

### Improved
- "Send an Email from an Alias" now lets you search the sender alias dropdown by the alias description

### Fixed
- "Send an Email from an Alias" no longer shows a "Failed to fetch latest data" error when no text is selected

## [AI Alias Creation] - 2026-05-07

### Added
- New "Create Alias with AI" command: describe a purpose in plain language and AI generates a meaningful alias name and description

## [Self-hosted Support] - 2026-01-15

### Added
- Support for self-hosted Addy instances via the Custom URL preference

## [Send Email from Alias & Improvements] - 2025-12-09

### Added
- New "Send an Email from an Alias" command to compose sender addresses for Addy aliases
- Auto-detection of recipient email from selected text
- Response caching for domain options and recipients endpoints (5-minute TTL)
- Generic type support to API fetch wrapper
- Centralized error handling utility

### Changed
- Upgraded `@raycast/api` from 1.94.0 to 1.100.3
- Upgraded `@raycast/utils` from 1.19.1 to 2.0.1
- Migrated ESLint configuration from `.js` to `.mjs` with enhanced import ordering rules
- Renamed `APIError` to `AddyError` with improved status tracking
- Refactored API methods to reduce code duplication

### Improved
- Better TypeScript type safety across API interactions
- Enhanced error handling with status code tracking
- Automatic JSON response parsing in fetch wrapper

## [Feature] - 2025-03-20
- Added support for creating custom aliases through a form.
- Improved alias management with list and detail views.

## [Enhancements] - 2023-12-12
- Updated API endpoint to `https://app.addy.io/api/v1`
- Fixed a bug where `anonaddy.me` was used by default. Now default domain selected in Addy is used.

## [Initial Version] - 2022-09-26
