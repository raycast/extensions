# Changelog

## [Multi-Browser Search] - {PR_MERGE_DATE}

- Search Google Chrome and ego lite together. Enable ego lite in **Browsers and Profiles** and choose profiles for each browser.
- Use **Filter by Space** to search Chrome alongside one ego lite Space. **Filter by Browser** narrows the list without clearing your query.
- With the optional ego-browser CLI, type `/s` to find tabs and Spaces or `/s #4` to browse one Space. Customize the **⌘⌥S** shortcut in **Shortcut Settings**.
- Press **Return** on a background tab to switch to its Space and select the original tab. This requires Accessibility access for Raycast on macOS.
- Distinguish tabs with the same URL by profile, Space, and cached site icon. Use **Refresh Tabs and Spaces** to pick up changes.
- Show early results while other sources load, reuse unchanged index rows, and retry failed sources independently.
- Avoid scanning history during Space search and reduce peak memory when loading large histories from multiple profiles.
- Fix opening a new tab without an existing window and distinguish closed tabs from closed windows.

## [Initial Version] - 2026-11-04

- Search Chrome tabs, bookmarks, and history with Chinese, Pinyin, initials, and English.
- Combine domains and space-separated words, with optional full-URL and strict search modes.
- Filter results by source or Chrome profile and customize result counts and shortcuts.
- Reuse an unavailable preview shortcut without hidden conflicts blocking settings saves.
- Focus existing tabs or open pages in a new tab or the captured current tab.
- Preview page content with the official Raycast Browser Extension, including matched title/URL highlights and source badges.
- Keep previous results visible while debounced searches load.
