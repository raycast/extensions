# [Dia](https://diabrowser.com) - An AI-powered browser from the makers of Arc

Search and quickly navigate your Dia browser's history and bookmarks on macOS and Windows. Search and control live tabs and spaces on macOS and through an experimental Windows backend. Open results in Dia or other browsers, or copy websites to share them.

## 🔍 Unified Search Command

Use a single unified search command. Use this to search for pinned tabs, open tabs, history items, and get Google suggestions for your search queries. Use the dropdown menu to filter your search to a specific category.

> **💡 Pro Tip:** Assign a global hotkey to the "Search" command to use it even quicker, e.g. "⌘ + ⌥ + L".

## 🚀 Features

- Use the Search History command to browse your previously visited websites
- Use the Search Tabs command to search and switch between open and pinned tabs from every Dia space. Tabs are grouped by space with the space name or a dot in its color on every row (choose in the Space Label preference), ⌘P filters by space, and ⌘K offers "Switch to Space" actions
- Use the Search Extensions command to search Dia's extensions and open them in the current space. It picks the extension from Dia's Extensions menu (Raycast needs Accessibility access) and falls back to opening the extension's popup in a tab
- Use the Switch Space command to pick a Dia space by name and switch the front window to it. Each space shows its color, and the active one is tagged. On macOS with no Dia window open, it lists the spaces it last saw and opens a window in the one you pick
- Copy websites in different formats such as URL or Markdown to quickly share them
- Create new regular and incognito windows

## 📦 Requirements

- macOS: Dia Version 1.7.0 or higher
- Windows: Raycast for Windows and Dia installed for the current Windows user

## Windows support

Search Dia, Search History, Search Bookmarks, Search Extensions, and Open URL in Dia are available on Windows. The extension discovers the packaged Dia browser data under `%LOCALAPPDATA%\Packages\TheBrowserCompany.Dia_ttt1ap7aakyb4\LocalCache\Local\Dia\User Data`, with `%LOCALAPPDATA%\Dia\User Data` as a fallback. It opens links using Dia's Windows app ID, without changing your default browser.

An experimental PowerShell backend uses Windows UI Automation for Search Tabs, focusing/closing tabs, reading page text, listing/switching spaces, New Tab, New Window, and New Incognito Window. Dia must already be open. For tab and space operations, the helper attempts to temporarily reveal a hidden sidebar and restore it afterward, including after errors. The helper recognizes the invoke-only “Toggle sidebar” control in Dia 1.10 when the sidebar is absent and browser controls are visible. It also recognizes explicit hidden states. If the layout is ambiguous, it asks you to show the sidebar manually. Consecutive actions reuse the PowerShell process for up to 15 seconds of idle time. The macOS version requirement does not apply on Windows. The helper runs without a console window, respects the system's PowerShell script policy, and allows up to 60 seconds for all-space searches and 15 seconds for other commands. It does not enable remote debugging or install a browser extension.

Windows limitations:

- Search Tabs briefly visits each space in each readable window and restores the original space after collecting its tabs. The dropdown filters those results. Focusing a result switches its window to the tab’s space. In Search Dia, choose Open Tabs (All Spaces) to search across spaces. The default All view checks active spaces only to avoid switching spaces during routine searches. Get Tabs, Select Tab, Close Tab and Get Tab Contents search every space by ID or query and stop if any window could not be searched. With no target, tab actions use the focused tab.
- Windows reads the selected page URL and checks each tab for a web URL in its accessible help text. Tabs without an exposed URL are searchable by title. Dia 1.10 can expose pinned tiles as unnamed images or omit them entirely. Windows search can miss these tabs, omits the pinned-tab filter and currently reports `isPinned: false` (unknown, not proof that the tab is unpinned).
- Reading a tab or closing it first selects it and brings Dia forward. Page reading uses accessibility text, not JavaScript, and cannot reliably report loading state. Wait for the page to load before reading it.
- UI Automation tab IDs are temporary. If Dia rebuilds the sidebar (including when it is hidden/revealed), auto-archives a tab, or restarts, refresh results before acting. Stale IDs fail rather than selecting another tab with the same title. If repeated sidebar rebuilding invalidates results, keep the sidebar visible while using tab actions.
- Temporarily revealing the sidebar can briefly change the layout. Restoration is best effort: if Dia hangs, the helper is terminated, or accessibility becomes unavailable, hide it manually. Check the result before retrying an action after a timeout.
- Closing requires a unique, enabled English "Close tab" button inside the selected tab. If necessary, the helper briefly moves the pointer over that row to reveal the button, then restores the pointer unless you moved it. Unsupported controls return an error without sending a keyboard shortcut.
- New Window accepts a Dia space name in the Profile argument. It opens a new window and switches only that window to the requested space. This requires English menu labels and does not create Chromium profiles.
- Dia UI changes can require updating the helper. Ambiguous controls and unsupported layouts return errors instead of guessing.

Search Extensions reads installed extensions from all discovered profiles. On Windows, Open Extension tries an exact match in Dia’s Extensions menu. If the menu has no matching entry, it opens the popup URL or settings page in the current profile. Selecting a specific Chromium profile is unsupported.
