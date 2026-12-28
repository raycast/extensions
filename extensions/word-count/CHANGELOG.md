# Word Count Changelog

## [Update] - {PR_MERGE_DATE}

- Show a separate letter count in Count, the overlay, and screenshot results. For example, `你好，世界！` has 6 characters, 4 letters, and 2 words.
- Use `Intl.Segmenter` to count characters, words, and sentences across languages. Chinese, Japanese, and Korean word counts now follow word boundaries.
- Count combined emoji and letters with combining accents as single characters. Recognize sentence endings such as `。`, `！`, and `？`.

## [More accurate Chinese counts] - 2026-12-28

- Stop counting quotation marks, dashes, ellipses, middle dots, brackets, slashes, and invisible characters as words.
- Count 〇 and 々 as characters in Chinese and Japanese words.
- End a sentence at a line break, and keep a sentence together around an ellipsis.
- Estimate reading and speaking time with Chinese speeds for Chinese characters.

## [Faster multilingual counts] - 2026-12-20

- Count words and characters together without building a list of every character.
- Recognize Chinese and Japanese sentence endings and count supplementary Han characters individually.
- Separate counts and time estimates into rows and use singular labels for a count of one.

## [New Feature] - 2026-01-28

- Create new command to show overlay rather than open raycast window
- Is meant for quickly checking word count without being intrusive, keeping the current app in focus

## [Update] - 2026-01-27

- Add Raycast Cross-Extension badge to readme

## [New Feature] - 2026-01-19

- **Added screenshot-based word counting** - Capture any text on screen and get instant counts using OCR
  - New "Count from Screenshot" command (macOS only)
  - Uses [ScreenOCR](https://www.raycast.com/huzef44/screenocr) extension via cross-extension integration
  - Displays results in HUD notification
- Updated dependencies to the latest Raycast stack
- Updated ESLint tooling to v9 using the provided guide

## [Update] - 2025-04-07

- Added logic for properly counting CJK characters as "words"

## [Moved contributor] - 2024-04-15

- No changes were made in the code.

## [Improvements] - 2023-01-21

- Added passing the selected text to the form

## [Update] - 2023-08-22

- Added reading and speaking time ⌛

## [Update] - 2022-11-21

- Updated action panel hotkey from ⌘ + W to ⌘ + T due to collision.

## [Whitespace Preset] - 2022-11-01

- Whitespace is now included in the word count by default.

## [Created Word Count] - 2022-07-27

Initial release 🎉
