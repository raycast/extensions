# Google Fonts Changelog

## [2.0: The Whole Catalog] - {PR_MERGE_DATE}

- Every family on Google Fonts, read live from fonts.google.com: about 1,950 today (up from 1,428), including Instrument Sans, Geist, and Figtree. New families appear without an extension update. Refresh Catalog (⌘R) shows what changed.
- Search by designer as well as family name. Filter by What's New (added in the last 90 days), by category, or by fonts.google.com's style tags: Feeling, Serif, Script, Appearance, and more. The filter is remembered between launches.
- Install Font (macOS) keeps fonts in their own library folder, so you can turn a family off and back on without downloading it again. Download Font Files saves every file plus the license.
- New Manage Google Fonts command: activate, deactivate, update, or uninstall installed families. It can also move families from ~/Library/Fonts into the library, except fonts installed with Homebrew.
- Show About and Show License open Google's description of the family, its designers, and its full license text.
- Previews are drawn from each family's own letterforms and stay legible in light and dark themes.
- Copy a link tag, an import rule, or a font-family declaration. Variable fonts embed their full axis ranges. Choose Styles… shows every style drawn in its own weight, so you can pick exactly the ones to embed.
- Fixed: selecting weights with italics produced the wrong CSS (700 + 300 Italic embedded 300 + 700 Italic, and Regular + Italic dropped the italic).
- Optional Google Fonts API key preference: the official Developer API is used if fonts.google.com is unavailable.
- Changed: Return installs a family, activates it if it is off, or opens Manage Font. The Font Variants screen is now Choose Styles…

## [Cross-Platform Keyboard Shortcuts] - 2026-01-29

- Updated `Keyboard` shortcuts to be cross-platform

## [Enhancement] - 2023-11-15

- Added the possibility to download the font family from the variants view

## [New Feature] - 2022-08-15

- Add ability to view/download selected font family.

## [Added Google Fonts] - 2022-08-03

Initial version code
