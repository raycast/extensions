# NTS Radio Changelog

## [Fix Crash on Episodes Without a Location] - {PR_MERGE_DATE}

- Opening an episode that has no location no longer crashes. The Location row is hidden instead.

## [Fix Searches With Special Characters] - 2026-12-28

- Search finds shows and episodes when the text contains characters such as `&`, `#` or `+`, for example `Chris & Cosey`.
- Searching for a track on Spotify, Discogs or YouTube keeps characters such as `&`, `#`, `?` and `+` in the title or artist instead of cutting the search short.

## [Initial Version] - 2023-05-07
