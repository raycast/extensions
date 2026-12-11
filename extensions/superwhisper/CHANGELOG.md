# superwhisper Changelog

## [Meetings] - {PR_MERGE_DATE}

- Added Search Meetings, which searches your meetings and shows each one's summary, private notes, date and people. Copy or paste a summary, or copy the full transcript.
- Added the Recent Meetings widget for Root Search, with your latest meetings and a shortcut to open Superwhisper to start a new one.
- Added AI tools so Raycast AI can list, search and read your meetings.
- Meetings are read with the Superwhisper CLI. Set its location in preferences if it isn't found automatically.
- Renamed the extension to Superwhisper, so Raycast AI shows it as Ask Superwhisper.

## [Recording Directory: copy/paste and single extension preference] - 2026-06-09

- Copy Last History and Paste Last History now read the Recording Directory from preferences when set, matching Search History behaviour; they fall back to `~/Documents/superwhisper/recordings` when not configured.
- Recording Directory is now configured once at the extension level (Preferences > Extensions > Superwhisper) and shared by Search History, Copy Last History, and Paste Last History; the duplicate per-command setting was removed.

## [Paginate Search History to fix memory crash] - 2026-06-09

- Fixed Search History crashing with an out-of-memory error on large recording libraries by loading the list one page at a time instead of reading every `meta.json` up front.
- Search History now sorts recordings cheaply by modified time and only parses transcripts for the page on screen, with more loaded on scroll.

## [Copy/Paste Last History and fix missing meta files] - 2026-03-08

- Added no-view commands to copy or paste the most recent Superwhisper transcript.
- Added command settings to choose AI Processed vs Unprocessed transcript variant for copy/paste behavior.
- Added a configurable recording directory picker to Search History and made its "Copy Last History" action use the latest available transcript (processed first, fallback unprocessed).
- Fixed history loading to skip incomplete/corrupt recording folders instead of failing when `meta.json` is missing.
- Improved search history rendering and copy actions when metadata fields are missing.

## [Added Search History] - 2025-04-27

## [Improvements to select mode] - 2024-07-09

- Preference to configure modes directory, defaulting to ~/Documents/superwhisper/modes
- Improved error handling and used hooks from @raycast/utils for select mode command
- Visual refresh for Set Modes command to provide extra metadata/accessories from JSON file

## [Added setapp bundle check] - 2024-03-14

## [Initial Version] - 2023-12-19
