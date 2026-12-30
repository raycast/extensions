# Ardia Changelog

## [Filter Search Tabs] - {PR_MERGE_DATE}

- Search Tabs: filter by top apps, pinned or unpinned tabs, with a total for each across all profiles; your last choice is remembered
- Search Tabs: hide the blank tab Ardia keeps in an empty space

## [Tab Mentions, Recently Closed and Containers] - 2026-12-28

- AI: mention an open tab in AI Chat (`@` → Ardia → Tabs) to send its title, URL and page text with your message; a sleeping tab is woken in the background
- New Recently Closed command: search and reopen closed tabs, tab groups and windows
- Search Tabs: send a tab to another synced device
- Profiles and New Window in Profile: open a new window in a container
- Close the Raycast window after activating a tab in Tab Groups, focusing a window in Windows and opening a history entry in Search Tabs and History
- Update `@raycast/api` to 2.x

## [Close Raycast After Activating a Tab] - 2026-12-27

- Search Tabs and Search Tabs and History now close the Raycast window after activating a tab, also when Ardia is already the frontmost app

## [Fix CLI Detection] - 2026-12-23

- Fix "The ardia CLI was not found" when Ardia's command line tool has no symlink in `~/.local/bin`: the extension now also checks Ardia's own application support folder and your login shell's PATH
- Clearer error message and `~` support in the Ardia CLI Path preference

## [Page Text and Quick Commands] - 2026-12-14

- AI: new Get Tab Contents tool reads a tab's visible text in the background, waking sleeping tabs, so Ardia can summarize the page you're on
- New Open URL command: opens a URL or a web search (engine selectable in preferences) in a new tab, or the URL on the clipboard
- New New Tab and New Incognito Window commands

## [Initial Version] - 2026-12-08

- Tabs, groups, profiles, extensions, Air Traffic rules, history, bookmarks, downloads, windows, menu bar and AI tools
