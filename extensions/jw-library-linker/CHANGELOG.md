# JW Library Linker Changelog

## [Support the New JW Library for Mac] - {PR_MERGE_DATE}

- Open and copy HTTPS finder links for Bible passages, publications, meetings and text bookmarks.
- Search downloads and the active bookmark profile in the new Mac app. This release requires the Tauri version of JW Library.
- Find the German meeting material by date. When it is missing, Raycast suggests the download you need. The extension no longer uses Accessibility or Automation to select a tab.
- Include previously missed study Bible index results and open chapter bookmarks at the beginning of the chapter.

## [Open This Week’s Meeting Material] - 2026-12-28

- Use `m`, `meeting`, or `meetings` to open the German meeting workbook on weekdays and the Watchtower study article on weekends.
- Open the native Meetings tab from the action menu or when the local article is unavailable. This action may require macOS Accessibility and Automation permissions.

## [Initial Version] - 2026-11-15

- Open German Bible references and the Meetings tab in JW Library.
- Discover installed publications and open books, issues, and individual chapters.
- Browse chapter lists or search by chapter number and title.
- Search text bookmarks stored locally in JW Library.
- Preserve bookmark languages and Bible verse or publication paragraph anchors.
- Choose between installed editions when a publication symbol is ambiguous.
- Validate Bible chapter and verse bounds and explain ambiguous book aliases.
- Load local data asynchronously with cancellation, bounded caching, and refresh.
- Explain missing, busy, incompatible, and unreadable local data with recovery actions.
