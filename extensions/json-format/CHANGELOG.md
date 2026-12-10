# Changelog

## [Add Format like Prettier preference] - {PR_MERGE_DATE}

- Add a "Format like Prettier" preference. It puts the brackets of each object on their own lines instead of `[{` and `}, {`, and keeps short arrays like `[1, 2, 3]` on one line. It's off by default, so the current output doesn't change.

## [Fix large JSON freezing View Result] - 2026-12-07

- Fix: "View Result" in Format JSON and Format Array of JSON to JSONLines no longer freezes Raycast on large JSON. Both now use the same viewer as Format Selected JSON and Show, which shows the first "Max Initial Lines" lines and loads the rest with ⌘ + L.

## [Improve README] - 2026-12-07

- Rewrite the README to explain what each command does.

## [Fixes and Updates] - 2026-01-28

- Fix: Improve performance for large JSON rendering to prevent CPU freeze
- Add configurable "Max Initial Lines" preference (default: 10000) to limit initial rendering
- Add "Load All Lines" action (⌘+L) for viewing truncated content
- Show loading state instead of error during JSON parsing

## [Adds formatToJsonValue] - 2025-01-10

- Add a new command to format text into a valid JSON value with double quotes and escapes

## [Fix un-escaping JSON values] - 2025-01-09

- Adds a check to determine if the full payload is escaped before attemptiong to un-escape the entire payload

## [Adds formatSelectionAndShow] - 2024-12-06

- Add a new command to format JSON selected in the foremost editor and show it in the viewer

## [Adds support for escaped JSON strings] - 2024-10-02

- Correctly validate a JSON string that has been escaped

## [Improvements and fixes] - 2024-08-29

- Format JSON Lines: Make actions in sync with Format JSON command, i.e. copies the output to clipboard for "Format" action.
- Use toasts instead of HUDs to color-code messages/prompts.
- Format JSON and JSON Lines: Add a detail view to view decorated JSON in markdown.
- Added new command to format JSON selected in the foremost editor.
- Upgraded dependencies to resolve critical security vulnerabilities.
- Minor refactoring and linter fixes.

## [Adds support for JSONLines formatting] - 2024-04-22

- Add formatting from JSON/JS Object Array to JSONLines

## [Fix json () bug] - 2024-02-20

- Fixed bug where json with "()"" was not being recognized, for example `{"color": "rgba(0, 0, 0, 0.5)"}`

## [Adds support for parsing stringified JSON] - 2023-06-29

- If the JSON is stringified, it will be parsed before formatting

## [Allow to Preview Formatted JSON] - 2023-04-04

- Ability to view formated JSON
- Added new action to view formatted JSON
- Ability to recognize invalid input

## [Format JS Objects] - 2023-02-12

- Ability to format JS Objects

## [Added Clipboard Copy Paste] - 2023-02-07

- Ability to copy, format and paste from clipboard directly

## [Fixes] - 2022-04-20

- Moved indentation to preferences

## [Added Format JSON] - 2021-12-10

- Initial version
