# Raindrop.io Extension Changelog

## [Open Random Bookmark] - {PR_MERGE_DATE}

- Open a random web bookmark from across your library.

## [Remember the Last Bookmark Destination] - 2026-12-23

- Enable “Use the last selected collection” to reuse the last successful save destination in Add Bookmarks and Save Browser Tab. Editing a bookmark keeps its own collection.

## [Browser Tab Title] - 2026-12-11

- Save Browser Tab now uses the tab's own title instead of re-fetching the page to find one

## [Helium Support] - 2026-09-30

- Add AppleScript fallback support for Helium browser in the Save Browser Tab command

## [Fixes] - 2026-05-04

- Add AppleScript fallback support for Arc browser in `src/hooks/useBrowserLink.ts`

## [Fixes] - 2026-03-31

- Fix loading collections in the Save Browser Tab form by building the dropdown options directly from the collections API response.

## [Windows/Linux Compatibility] - 2026-01-07

- Add Windows to the list of supported platforms.

## [Windows/Linux Compatibility] - 2026-01-06

- Add platform check to skip AppleScript fallback on non-macOS systems
- Show helpful error message directing users to install Raycast Browser Extension

## [Enhancements] - 2026-01-06

- Added support for Dia browser.

## [Quick Add Bookmark] - 2026-01-01

- Added Quick Add Bookmark command for saving URLs instantly without opening a form
- Automatically fetches page title from URL

## [AI Assistant] - 2025-11-17

- Added Raycast AI tooling so you can mention `@raindrop-io` in Raycast AI to search, inspect, and summarize bookmarks.
- Added AI support for saving links via natural language, including automatic collection lookups and confirmation prompts.
- Documented the new functionality in the README.

## [Enhancements] - 2025-11-03

- Add a "Note" field to the bookmark creation and editing forms.

## [Open in Secondary Browser] - 2025-10-01

- Specify a secondary browser for opening bookmarks (ref: [Issue #21699](https://github.com/raycast/extensions/issues/21699))
- Modernize to use latest eslint configuration
- Removed `node-fetch`

## [Enhancements] - 2025-09-09

- Show collection cover icons in dropdowns (search filter and add/edit forms); fall back to folder icon when no cover is available.

## [Moved contributor] - 2025-09-09

## [Enhancements] - 2025-08-30

- Prefill Add form from launch context (URL/title) for smoother adding from external sources; increases universality and works well with minimal/keyboard-centric browsers like QuteBrowser.

## [Enhancements] - 2025-08-06

- Use Browser Extension API when available for retrieving URL and title

## [Enhancements] - 2025-08-04

- Add support for Zen Browser.

## [Enhancements] - 2025-05-05

- Add Edit Bookmark action ([#18855](https://github.com/raycast/extensions/issues/18855))

## [Enhancements] - 2025-04-22

- Add option to fetch all results, i.e. perform multiple API requests for each result page
- Set maximum items for raindrop requests

## [Enhancements] - 2025-02-05

- Add option to specify sorting behavior

## [Enhancements] - 2025-01-05

- Add tags display preference and update bookmark item rendering

## [Enhancements] - 2025-01-02

- Close Raycast after saving browser tab ([#16052](https://github.com/raycast/extensions/issues/16052))

## [Enhancements] - 2024-12-20

- Add option to search on title only ([#8939](https://github.com/raycast/extensions/issues/8939) and [#13867](https://github.com/raycast/extensions/issues/13867)).

## [Enhancements] - 2024-09-14

- Add title field ([#14363](https://github.com/raycast/extensions/issues/14363)).

## [Enhancements] - 2024-08-14

- Added support for Orion browser.

## [Enhancements] - 2024-07-28

- Added support for Vivaldi ([#13524](https://github.com/raycast/extensions/issues/13524)) and Brave browsers.
- Improve UI for collections (name first, then path) (should fix [#12909](https://github.com/raycast/extensions/issues/12909))

## [Enhancements] - 2024-06-07

- Added ability to save currently opened browser tab.

## [Fixed a typo] - 2024-05-02

## [Enhancements] - 2024-01-25

- Adds a preference to display additional item and select display date in list.
- Add icons by bookmark type(link, article, image, video, audio, document) in list.
- Add tooltip for title as bookmark link in list.

## [Maintenance] - 2024-01-09

- Add better error messages for reporting.

## [Save multiple links, create collections]

- Save multiple links to a collection at once. This is useful in saving entire browsing sessions or folders in Arc browser.
- Create new collections on the fly while saving links.

## [Fixes] - 2023-04-21

- Added a fix to avoid duplicate and empty collections in dropdown results.

## [Enhancements] - 2023-04-11

- Added possibility to add and delete bookmarks.

## [Fixes] - 2023-01-02

- Added a fix where some accounts with no collections or groups without collections failed to display results.

## [Add preference setting] - 2022-12-21

- Adds a preference checkbox to always use the last used collection in filter

## [Add collections filter] - 2022-12-16

- Adds a filter in the bookmarks list to be able to limit results to only in the selected collection

## [Add fallback icon] - 2022-08-03

- Adds Raindrop icon if bookmark has no favicon

## [Add details view] - 2022-07-14

- Adds action to open a detail view of the bookmark

## [Initial version] - 2021-10-19

- Adds commands for search and get latest bookmarks
