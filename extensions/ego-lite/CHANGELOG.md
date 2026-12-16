## [Fixed] - {PR_MERGE_DATE}

- Debounce bookmark search filtering in **Search Bookmarks** so rapid IME candidate-selection updates do not flash or leave the unfiltered list visible.

## [Fixed] - 2026-10-27

- Prevent bookmark search from exceeding Raycast's extension memory limit as the browser favicon database grows.
- Load only matching favicon images, reuse shared bitmaps, and fall back to generated icons when image limits are reached.

## [Added] - 2026-08-20

- Initial Raycast Store release with commands to create a tab and search local Ego Lite bookmarks and browsing history.
