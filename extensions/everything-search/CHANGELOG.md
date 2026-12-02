# Everything Search Changelog

## [Fix] - {PR_MERGE_DATE}
- Fixed first search returning no results after Raycast has been idle overnight (stale Everything IPC) ([#33637](https://github.com/raycast/extensions/issues/33637))

## [Fix] - 2026-11-03
- Fixed searches failing with "Error Searching Files" after Raycast has been running for a few hours

## [Fix] - 2026-10-26
- Fixed searches that contain `&`, `|`, `<`, `>`, `^` or `%`, or start with `-`, failing with "Error Searching Files" or returning wrong results

## [Fix] - 2026-10-15
- Fixed long and cut-off error message when Everything app is not running ([#32381](https://github.com/raycast/extensions/issues/32381))

## [Fix] - 2026-09-23
- Fixed `Show in Explorer` opening the Documents folder when the file name contains a comma

## [Fix] - 2026-09-11
- Fixed `Show in Explorer` opening the containing folder without selecting the file

## [Added SDK support for ARM64] - 2026-03-02
- Added support for the Everything SDK on ARM64 architecture.

## [Added ability to search through SDK] - 2026-02-27
- Added download dialog for Everything CLI if it's not installed
- Added ability to search with regular expressions
- Added ability to change max results count
- Added experimental feature to utilize Everything SDK module for searching

## [CLI Arguments] - 2026-02-26
- Added the ability to specify custom CLI arguments
- Everything 1.5a is now supported through `-instance 1.5a`

## [Added ability to search through CLI] - 2025-12-12
- Searching through the command line interface is now supported and is the default command enabled by the extension.
- The older command is still supported and can be configured through the command preferences and enabled manually.

## [Initial Version] - 2025-09-12
