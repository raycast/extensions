# Microsoft Edge Pinyin Search

Search open tabs and multi-profile bookmarks in Microsoft Edge with built-in offline Chinese Pinyin fuzzy matching.

## Features

- **Unified Tab & Bookmark Search**: Search open tabs across all Microsoft Edge windows alongside bookmarks from all Edge profiles (`Default`, `Profile 1`, etc.), with a dropdown filter for All / Tabs / Bookmarks / individual profiles.
- **Offline Chinese Pinyin Fuzzy Matching**: Supports Chinese characters, full Pinyin (`guge`), initials (`gg`), and arbitrary mixed prefixes (`gge`, `gug`, `jiwai`, `jinwai`), plus common polyphones and space-separated multi-keyword search across titles, folder paths, and URLs.
- **Real Local Favicons**: Reads cached favicons directly from Microsoft Edge's local `Favicons` database in read-only mode so both public websites and intranet/localhost bookmarks display their real icons offline.
- **Fast Actions**: Switch to an open tab, close a tab (`Cmd+Backspace`), open a bookmark in a new or current tab (`Cmd+Enter`), or copy URLs with keyboard shortcuts.

## Requirements

- macOS with Microsoft Edge installed.
- On first run, macOS will ask for Automation permission so Raycast can read and switch Microsoft Edge tabs.
