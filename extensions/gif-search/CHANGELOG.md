# GIF Search Changelog

## [Lighter GIPHY Clips Previews] - {PR_MERGE_DATE}

- GIPHY Clips previews use about 5x less memory and download about 5x less data, so long sessions no longer slow Raycast down. Searching a word again fills the grid about twice as fast. Copying and downloading a clip still gives the full-size file.

## [Trending GIFs Widget] - 2026-12-11

- Add a Root Search widget with trending GIF previews from GIPHY or Klipy.
- Copy GIF links, open source pages, and launch the full search from the widget.
- Refresh every 15 minutes and keep cached results available when a provider is unreachable.

## [Find GIFs by description] - 2026-11-28

- GIPHY and Klipy GIF searches now understand descriptions like "when the build finally passes" or "monday morning no coffee", not only literal words. Short searches work as before.

## [Add stickers, clips, memes and All Sources] - 2026-10-31

- Add GIPHY Stickers as a provider, with favorites, recents, and the Ask AI tool support.
- Add Klipy Stickers, Klipy Clips and Klipy Memes. All Klipy content works out of the box.
- Add an All Sources option that mixes GIPHY GIFs with Klipy GIFs, Stickers, Clips and Memes into one grid that keeps loading as you scroll.
- Remove the outdated note that Klipy needs a personal API key.
- Fix Copy GIF Square and Paste GIF Square on GIPHY Clips, which failed because they read the MP4 instead of the GIF.

## [Fix search pagination with invalid preferences] - 2026-09-30

- Fall back to 20 results per page when Max Results is empty or invalid, so scrolling can continue loading GIFs.

## [Add Ask AI Raycast Command] - 2026-09-27

- Add Ask AI search for GIFs and GIPHY Clips with direct media links.
- Add YAML evals for GIF and clip requests.

## [Separate GIF copy and paste] - 2026-09-18

- Paste GIF and Paste GIF Square now resolve the file and call paste directly, without copying first or closing the window before paste.
- Read the default action preference when building the action panel so it does not retain a previous selection.
- Add regression coverage for cached favorites, copy and paste operations, failures, and default actions.

## [Fix pasting and caching of GIFs] - 2026-09-17

- Fixed "Paste GIF" failing with a file-not-found error for every GIF, once any favorite had been copied
- Fixed Copy, Paste and Download serving a previously cached GIF instead of the one selected, when "Hide Filename" is turned on
- Fixed removing a GIF from Favorites leaving its cached file behind
- Fixed a download overwriting an existing file of the same name, and saving the server's response as a GIF when the request failed
- Fixed a download that fails partway leaving the toast spinning instead of reporting the error
- Fixed "Copy GIF Square" and "Paste GIF Square" ignoring the "Hide Filename" preference
- GIPHY Clips now keep their `.mp4` extension instead of being saved as `.gif`
- Favorites are now tracked per service, so GIFs that share an ID across providers no longer affect each other
- A provider that can't be reached no longer empties Favorites and Recents for every other provider

## [Improve provider error handling] - 2026-07-02

- Improve error handling for provider fetch/search failures reported in #24313, #24571, #25591, and #27216
- Show clearer failure messages when GIPHY, GIPHY Clips, Klipy, or Finer Gifs Club requests fail
- Fix pagination for providers that do not return a cursor, preventing unnecessary follow-up requests

## [Klipy API proxy & copy shortcut fix] - 2026-07-01

- Klipy now routes requests through Raycast's API proxy, removing the need for a personal API key
- Removed the Klipy API Key preference field
- Fixed GIF favorites loading for Klipy (individual GIF lookup now works)
- Use `Keyboard.Shortcut.Common.Copy` for the "Copy Page Link" action shortcut

## [Remove Tenor support] - 2026-06-30

- Removed Tenor from the GIF provider dropdown, preferences, API integration, URL detection, and extension metadata

## [Direct Favorites & Recents commands] - 2026-06-05

- Added a "Browse Favorite GIFs" command that opens straight into your favorites
- Added a "Browse Recent GIFs" command that opens straight into your recent GIFs
- Both commands can be assigned their own hotkey or alias for one-keystroke access

## [Add square GIF actions] - 2026-06-02

- Added new actions to copy and paste center-cropped square GIFs on macOS

## [Add Paste GIF Link action] - 2026-05-06

- Added a new action to paste a GIF link into the front-most application
- Added Windows shortcut support

## [Fix] - 2026-04-23

- Sort Recents by most recently visited first, and move an already-recent GIF back to the top when it's visited again

## [Add Klipy support] - 2026-02-05

- Add Klipy support

## [Faster Thumbnails] - 2025-12-17

- Speed up loading of thumbnails in large grid items

## [Enhancement] - 2025-09-29

- Add a new action to paste a GIF into the front-most application

## [Fix] - 2025-07-10

- Expanded Tenor URL detection in ⁠getServiceFromUrl.ts to ensure GIFs from ⁠tenor.com, ⁠c.tenor.com, and ⁠media.tenor.com are added to the "Recent" list in GIF Search.

## [Refactor] - 2025-04-14

- Refactored `copyFileToClipboard` to use Raycast APIs instead of relying on AppleScript.

## [Locale Support] - 2025-03-17

- Added locale support for Giphy and Tenor, configurable via Preferences
- Updated Raycast packages to latest versions

## [Enhancement] - 2024-11-25

- Update README with FAQs

## [Add download location preference] - 2024-11-17

- Adds a new preference to define the download location of GIFs

## [Hide Filename on Copy or Download] - 2024-11-04

- Adds a new preference to hide the original GIF filename when copying or downloading GIFs

## [Fix Recent GIFs can't be add to favorites] - 2024-10-08

- Fixes a bug where recent GIFs couldn't be added to favorites

## [Add 'Paste GIF Markdown' action] - 2024-09-06

- Added a new action to paste a Markdown-formatted link to the GIF into the front-most application

## [Fix favorites GIFS can't be removed] - 2024-09-02

- Fixes a bug where favorited GIFs couldn't be removed from the favorites list

## [Better Results] - 2024-04-19

- The extension now uses GIPHY Pro and Tenor v2 to have better GIF results
- The codebase has largely been revamped to make it easier to maintain

## [Use native pagination] - 2024-03-12

- Switched to using native pagination for better scrolling experience
- Allows for retrieving more results as the user scrolls with the mouse
- Updated dependencies for improved compatibility and performance

## [Cache favorite GIFs locally] - 2024-03-06

- Cache favorite GIFs locally to improve performance.

## [Added Extension Keywords] - 2024-01-30

- Added extension keywords, making it easier to find in the store.

## [Fix GIFS downloaded from GIPHY at lower quality] - 2024-12-01

- Fixes a bug where GIFs downloaded from GIPHY were of a lower quality than the original

## [Infinite Scroll] - 2023-12-02

- Add infinite scroll to the Trending and Search sections

## [Catch error when returning to Gif Details after Copy GIF] - 2023-10-18

- Catches `TypeError: dispatch is not a function` error that was displayed to the user

## [GIF Search Improvements] - 2023-10-02

- Remove the list layout to simplify both the extension's user experience and developer experience.
- Add "frecency" sorting to recents and favorites so that often-used GIFs come first.
- Add support for GIPHY Clips
- Add download GIF action
- Add action to load more GIFs

## [Add preference for Grid trending item size] - 2022-07-07

- Adds a new preference to control the size of grid items in the Trending view

## [Fix Tenor bug in Grid view] - 2022-07-05

- Fixes bug where medium-sized Tenor grid gifs weren't animating
- Switches the default layout type to grid
- Default initial state grid items to "small"

## [Add Grid Item Size option] - 2022-06-07

- Adds preference for controlling the Grid Item Size
- Use original gif files when displaying Large Grid items
- Removes "Show GIF Preview" preference. GIF previews are now solid and should always be shown

## [Added Grid Layout Support] - 2022-06-07

- Adds new option to display results in a Grid or a List

## [New Metadata] - 2022-05-09

- Adds a new icon
- Adds metadata to list items

## [Added new action] - 2022-04-25

- Adds a new action to copy as Markdown

## [Show "Recent" GIFs] -2022-04-13

- Adds a new "Recent" section that shows GIFs you recently performed an action on (excluding Favorites)
- Sorts Recents and Favorites by most recently used or fav'd
- Limits "Recents" and "Favorites" in initial views to 1/2 of the max result count

## [Add unified GIF search command & adding to favorites] - 2022-04-09

- Breaking: Remove separate service commands in favor of the one unified "Search for GIFs" command
- New: Unified "Search for GIFs" command that searches across GIF services
- New: Save GIFs as Favorites
- New: Favorites view to see and search favorite gifs across all services
- New: Preference for max number of search results (defaults to 10)
- Fix: Use gif slug as file name when copying file to clipboard
- Fix: Add section dividers to GIF Details Actions
- Fix: Add custom Empty States for Finer GIFs Club and Favorites view

## [Remove static GIF preview warning 🎉] - 2022-04-06

- Removes the warning about GIFs no longer animating, Raycast v1.32.0 supports GIFs in Details
- Update GIF preview preference to be enabled by default
- Reorder the default actions order based on user feedback

## [New GIF Details View with Metadata] - 2022-03-30

- Adds a GIF Details page that displays GIF metadata
- Fixes the jumpiness when jumping between GIF previews by giving all gifs a static 200px height
- Changes the attribution image based on the theme environment to enhance readability

## [Improved Experience] - 2022-03-22

- GIPHY and Tenor keys no longer required, downloads shared keys by default

## [New Customizations & New GIF Search Engine] - 2022-03-21

- Adds support for copying the GIF file itself (instead of the URL) to the clipboard via AppleScript
- Adds a "Secondary Action" preference to change the action on CMD + ENTER
- Adds a new command to search for GIFs from The Finer Gifs Club

## [New Features] - 2022-03-10

- Add GIF Preview Setting
- Add Default Action Customization
- Add Copy Page URL Option
