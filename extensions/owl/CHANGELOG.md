# OWL Changelog

## [Fix Duplicated Text] - {PR_MERGE_DATE}

- Fixed converted text being pasted twice when only one OWL is configured for the current language.

## [Basic handling for missing keyboard layouts] - 2026-05-19

- Added basic handling for missing keyboard layouts.

## [Filter Keyboards] - 2026-04-23

- Added filter for keyboards to show only those that match the languages.
- Added default OWLs when initializing and actions to reload that configuration.
- Added actions to delete multiple owls at a time.

## [Security Fix] - 2026-03-17

- Bump lodash/lodash-es to fix prototype pollution vulnerability (CVE-2025-13465)

## [Initial Version] - 2025-08-13

### Added

- Initial version of OWL with support for over 100 keyboards!
- Included support for various layouts including ANSI, ISO, and JIS.
- Added configure-owl command to set up OWL with your keyboard and current languages.
- Added owl command to activate one of your OWLs.
- Added keyboard preview using `⌘⇧i` and `⌘⇧o` for input and output when adding OWL to make sure 
you're using the correct layout.
- Added a screen to show the mapping of an OWL.
- Added a history section to show the last conversions made with OWL.
