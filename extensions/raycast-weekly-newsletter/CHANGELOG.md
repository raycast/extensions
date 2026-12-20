# Raycast Weekly Newsletter Changelog

## [Latest Posts Widget] - {PR_MERGE_DATE}

- Added a Root Search widget that opens recent issues on Substack and lets you copy their links.

## [Add Ask AI Raycast Command] - 2026-09-27

- Added AI tools to list recent Raycast Weekly posts and read full posts.
- Added YAML evals for finding and summarizing posts.
- Updated the Raycast API dependency to version 2.5.2.

## [Update Posts Loading and Cache] - 2026-05-06

- Updated Raycast dependencies to the latest compatible versions.
- Added paginated loading for older newsletter posts in the browse posts command.
- Added a clear cache action with Raycast's common refresh shortcut.

## [Updates] - 2026-03-25

### Changed

- Reduced the newsletter cache duration to 5 minutes so post stats refresh more frequently.
- Added a clear fallback state when a post fails to load instead of leaving the detail view stuck loading.
- Added failure handling when opening the subscription page.

## [Initial Version] - 2026-01-19

### Features

- Initial version
- Added a new command to browse and read the Raycast Weekly newsletter issues.
- Added a new command to subscribe to the Raycast Weekly newsletter.
- Added a new command to submit content to the Raycast Weekly newsletter.
