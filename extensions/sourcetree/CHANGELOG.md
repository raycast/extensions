# Sourcetree Changelog

## [Fix Folder Tree Recursion Crash] - {PR_MERGE_DATE}

- Guard `getFolderTree` against cyclic or missing parent references in Sourcetree's bookmarks plist to prevent `Maximum call stack size exceeded`

## [Enhancements] - 2026-01-06

- Modernize extension to use latest Raycast configuration
- Fix crash when Sourcetree is not in default location on start

## [Initial Version] - 2022-07-04
