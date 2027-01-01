# QR Code Scanner Changelog

## [Preview scanned URLs] - {PR_MERGE_DATE}

- Enable Show URL Preview to inspect a full URL before opening it. The preview takes priority over automatic opening. Scans still copy to the clipboard by default.

## [Fix] - 2026-04-04

- Updated URL handling behavior and preference defaults:
- **Old behavior:** scanned URLs opened automatically by default.
- **New behavior:** scanned URLs are copied only by default, and auto-open can be enabled via `Open URL Automatically`.

## [Fix] - 2026-03-30

- Replaced the npm `open` package with Raycast's built-in `open` from `@raycast/api` for URL handling. The npm package bypassed macOS's native URL dispatch, causing all URLs to open in the browser instead of their registered app handlers (deep-links). Using Raycast's `open` correctly delegates to macOS's `open` command, which respects universal links and custom URL scheme registrations.
- Removed the "Open in Browser?" confirmation dialog — URLs now open immediately in the correct app without an extra prompt.

## [Fix] - 2024-03-19

- Fixed a bug that the extension doesn't work when user set `Pop to Root Search` to `Immediately`.
- Updated the extension to use the latest Raycast API.
- Updated `JIMP` which solved `DEP0005`.

## [Fix] - 2023-06-12

- Removed async function declaration which broke React render function
