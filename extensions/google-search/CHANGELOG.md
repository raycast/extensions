# Google Search Changelog

## [Open Google Search when no text is selected] - {PR_MERGE_DATE}

- Enable Open Google Search When Empty in Google Search Selected Text to use one hotkey for both commands. If clipboard fallback is enabled, the clipboard is tried first.

## [Search Modes and Fixes] - 2026-12-14

- Add a Search Mode dropdown with All Results, AI Mode, and Classic (links-only results). Google Search remembers your last choice.
- Add an optional Mode argument to Google Search
- History shows the mode each search used
- Add a Suggestion Language preference. Suggestions use the system language by default.
- Remove the Return Key Action preference; the Search Mode dropdown replaces it
- Fix result rows losing their actions while typing
- Open the browser before saving to history, and make errors from Google Search Selected Text say what failed
- Trailing spaces no longer create duplicate history entries
- History keeps the 255 most recent searches
- Ask for confirmation before clearing all history
- Add Debug Logging and Strict Redaction preferences
- Redraw the AI Search Mode icon

## [Configure the Return Key Action] - 2026-11-24

- Choose whether Return opens a standard search or searches in AI mode in the Google Search command. Shift+Return runs the other action.

## [Add AI Search Mode] - 2026-11-17

- Add Google AI Search Mode command (`aiSearch`)
- Add toggle action (`⇧↵`) to switch between regular search and AI search mode
- Preserve default `⌘↵` shortcut for Copy URL action in regular search
- Correctly open direct destinations for navigation suggestions in both modes
- Ensure copied links in AI mode preserve `udm=50`
- Display context-aware shortcut hints based on active search mode

## [Fix Suggestion Errors] - 2026-10-11

- Fix "Premature close" error toast appearing while typing quickly
- Fix loading indicator staying on after a failed suggestion request
- Searches from "Google Search Selected Text" are no longer saved when search history is turned off
- Trim surrounding spaces from selected text before searching, and merge older history entries that differ only by those spaces
- Add a Copy Error action to failure toasts
- Move "Use Clipboard Fallback" to the Google Search Selected Text command settings
- Show each result once, even when a suggestion matches the search or a history entry
- Move a search back to the top of history when it is opened again
- Mark Remove from History and Clear All History as destructive actions
- Add an optional Query argument, and start from the typed text when used as a fallback command
- Replace `node-fetch` and `iconv-lite` with the built-in `fetch`
- Update dependencies

## [Update] - 2026-07-13

- Update Google G icon

## [Add Keyboard Shortcuts] - 2026-07-10

- Add common keyboard shortcuts to Copy Suggestion, Remove from History, and Clear All History actions
- Fix Remove from History shortcut to use the standard Remove shortcut instead of Duplicate

## [Update] - 2026-01-26

- Fix issue with search text containing special characters

## [Windows] - 2025-11-06

- Release extension for Windows

## [Update] - 2025-02-22

- Add clipboard fallback preference for selected text searches

## [Update] - 2024-11-21

- Add a command to search Google with the selected text

## [Update] - 2024-08-06

- Add an action for setting result as search text

## [Update] - 2022-12-10

- Fixes an issue that caused the extension to crash

## [Update] - 2022-12-09

- Add an action for copy suggestion to clipboard
- Add a toggle for search history in preferences
- Always have current search at top [Google Search] Always have current search at top
- Improve searching of history Google Search: Improve searching of history
