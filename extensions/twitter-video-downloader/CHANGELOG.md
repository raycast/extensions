# X/Twitter Video Downloader Changelog

## [Added images, media filter, filename template] - {PR_MERGE_DATE}

- Download original-resolution images alongside videos and GIFs from both commands. The multi-media preference now applies to all matching items in a post.
- Filter downloads to images only, videos and GIFs only, or both.
- Use the existing filename template for images as well as videos; the matching file extension is appended automatically.
- Renamed Download Video to Download Media, and Download Video from Clipboard to Download Media from Clipboard.

## [2.1.0] - 2026-09-29

- Updated to `@raycast/api` 2.5 and `@raycast/utils` 2.3. Requires Raycast 2.
- "Open Download Folder" shortcut now uses Ctrl+Shift+F on Windows.
- Updated dev dependencies (ESLint, Prettier, type definitions).

## [2.0.0] - 2026-05-05

- New "Download Video from Clipboard" no-view command. Assign a hotkey to download instantly without opening a form.
- Multi-video tweet support: every video in a thread can now be saved in one run (configurable).
- Existing files are never overwritten; duplicates get a `(2)`, `(3)`, … suffix.
- "Download Video" now accepts an inline URL argument from Raycast root search (Tab to focus the URL pill).
- Robust URL parsing for `twitter.com`, `mobile.x.com`, query strings, `/photo/N`, `/video/N`, and missing schemes.
- Extension preferences: set a default download folder, customize filename via `{username}`, `{tweetId}`, `{index}`, `{date}` placeholders, and toggle multi-video behavior.
- Migrated to `@raycast/utils` for `useForm`, `showFailureToast`, and standardized error handling.
- Refreshed extension icon.
- Updated to `@raycast/api` 1.104, ESLint 9 flat config, TypeScript 5.8, Node 22 types.

## [1.1.0] - 2024-06-15

- Added the ability to change the download folder.

## [Initial Version] - 2023-09-05

- Initial version of the extension is released.
