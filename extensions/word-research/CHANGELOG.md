# Word Research Changelog

## [Add Widget] - {PR_MERGE_DATE}

- Add a **Top Word** widget that shows the top searched word, total discoveries, and total words indexed above Raycast's root search.

## [Cancellable Discovery] - 2026-10-13

- Keep the previous discovery available when dismissing the repeat-input form with Esc.
- Allow cancelling discovery and entering another word without relaunching the command.
- Abort obsolete requests and prevent stale results from replacing the current discovery.
- Stop proof-of-work on cancellation and avoid caching cancelled responses.

## [Initial Version] - 2026-03-19
