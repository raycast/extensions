# Unicode Symbols

## [Whitespace and Custom Keywords] - {PR_MERGE_DATE}

- Find spaces and non-breaking spaces by pasting them into search.
- Use Edit Search Keywords to add or remove personal search terms for any symbol.

## [Fix Frontmost App Error] - 2026-12-18

- Stop showing a "Failed to fetch latest data" error when the frontmost app has no bundle (ref: [#35359](https://github.com/raycast/extensions/issues/35359))

## [Save as Snippet] - 2026-07-18

- Add 'Save as Snippet' action

## [Bugfix] - 2026-06-24

- Center symbols in Grid view on Raycast 2.0 for macOS (ref: [#28943](https://github.com/raycast/extensions/issues/28943))

## [Add README] - 2026-02-10

- Add README to explain to users how to configure the extension, in order to prevent unnecessary issues to be opened.

## [Update Keyboard Shortcuts] - 2025-12-18

- Update keyboard shortcuts for Windows compatibility
- Change the "copy" and "paste" shortcuts to not clash with native shortcuts (ref: [Issue #23441](https://github.com/raycast/extensions/issues/23441))

## [Bugfix] - 2025-10-30

- Fixing an issue where it is filtered out characters because of improper search logic (ref: [#22508](https://github.com/raycast/extensions/issues/22508))

## [Bugfix] - 2025-10-13

- Fixing an issue where the extension does not show proper icons in the Grid view on Windows (ref: [#22082](https://github.com/raycast/extensions/issues/22082))
- Remove `encode`, opting for a built-in method instead
- Add Favorites functionality
- Improve search performance
- Add Copy (Unicode Escape) to Clipboard action
- Refactor code to use hooks and clean up the codebase

## [Improvements] - 2025-10-10

- Added Windows support as this is not using any macOS specific APIs

## [Improvements] - 2025-09-24

- Update to `unidata16` to version `1.1.0`, which contains a bit more info
- Improve generate script to add back Tab and add mirror and age code
- Update Grid/List item actions to reset filters on the top
- Search for number in the `1/2` format as well

## [Improvements] - 2025-09-17

- Update to `unidata16` to version `1.0.0`, which contains the latest Unicode data set (version 17.0.0)
- Add additional Latin Extended blocks to the dataset
- Add previous "CHARACTER TABULATION" (tab whitespace character) change to the 'generate' scripts so it isn't lost in future updates
- Update dev dependencies

## [Improvements] - 2025-07-20

- Added the "CHARACTER TABULATION" (tab whitespace character) to the datasets.

## [Improvements] - 2024-12-17

- Added option to set Primary Action (`copy`/`paste`) - ([#15901](https://github.com/raycast/extensions/issues/15901))
- Updated (dev) dependencies

## [Improvements] - 2024-10-11

- Updated the paste action to dynamically show the name and icon of the frontmost application.

## [Improvements] - 2024-09-30

- Added full dataset with option in settings to enable/disable. Full Dataset contains +40.000 characters. This is only supported in Grid view.
- Added option to copy the optional `HTML` entity of the selected character (e.g. `&amp;`)
- Added a browser view for the character in [compart](https://www.compart.com/en/unicode/)
- Made the JSON files smaller by renaming the fields. This does break the cache, so the cache key is renamed to `recently-used-v2`

## [Improvements] - 2024-09-20

- Added extra characters to Superscript and Subscript set ([#14533](https://github.com/raycast/extensions/issues/14533))
  - This is purely a visual thing, doesn't change the actual character sets
  - Also added an indicator to show that this character is actually in a different set
- Fixed an issue where the extension breaks on `Ancient Symbols` in List Mode ([#14562](https://github.com/raycast/extensions/issues/14562))
- Improved search, wasn't properly filtering characters in Fuse.js
- Updated to `unidata16`, which uses the latest `16.0.0` Unicode data
- Updated dependencies

## [Filter irrelevant characters] - 2024-05-21

- Added a filter to remove irrelevant characters from the list (#12487)

## [Added Latin Extended Additional] - 2024-03-11

- Added the Latin Extended Additional character set, totalling to 5195 characters
- Updated dependencies

## [Added symbol search] - 2024-02-08

- Added the ability to search for the exact symbol. This works with the integer code (e.g. `U+1F600`), the hex code (e.g. `1F600`) or the symbol itself (e.g. `😀`).
- Bumped dependencies
- Minor bugfix: Not showing the following symbols correctly in grid: `&<>`

## [Minor bugfix] - 2023-12-13

- Fixed a minor bug that breaks the item grid over cached items (#9664)

## [Major refactor] - 2023-12-01

- Upgraded `@raycast/api@^1.63.0` and other dependencies
- Added 'Grid' view (now the default view)
- Added a Character set selector to the search bar
- Added an option to copy the HEX code of the selected character (used in development of html/css)
- Added an option to copy the HTML entity of the selected character (used in development of html)
- Added extra character sets, totalling to 4940 characters
- Refactored a large portion of the code to make it more maintainable
- Updated screenshots

## [Added a few aliases] - 2022-12-06

## [Added screenshots] - 2022-11-17

## [Added some common symbols] - 2022-03-21

- Added , ⌘, ⌥, ⏎, ⌫ to the list

## [Unicode Symbols extension] - 2021-11-17

- Added first version of Unicode Symbols
