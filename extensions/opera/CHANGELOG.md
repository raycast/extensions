# Opera Changelog

## [Fix Opening Tabs With No Open Window] - {PR_MERGE_DATE}

- Fix: opening a new tab, search, history entry or bookmark failed when Opera was running with no window open
- Fix: searches containing characters such as `"`, `&` or `#` failed or were cut short
- Fix: history entries and bookmarks with a quote in their address failed to open

## [Fix History Search With Special Characters] - 2026-11-11

- Fix: searching history for text with an apostrophe failed with an SQL error
- Fix: `%` and `_` in a search now match literally instead of acting as wildcards

## [Change to Default Profile Path + Modernize] - 2025-09-08

- Fix: would show as not installed due to changed path (see next point)(ref: [Issue #21403](https://github.com/raycast/extensions/issues/21403))
- Update to use "Default" Profile Path ([Opera forums](https://forums.opera.com/topic/65555/introducing-opera-102/32#:~:text=The%20data%20loss,files%20and%20folders%3A))
- Add better error handling when dealing with `AppleScript`
- Modernize to use latest Raycast configuration
- Removed `run-applescript`

## [Initial Version] - 2022-12-17

- Add Opera Open Tab action
- Add Opera Search Tabs action
- Add Opera Search History action
- Add Opera Search Bookmarks action