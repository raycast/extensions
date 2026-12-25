# Ardia Changelog

## [Close Raycast After Activating a Tab] - {PR_MERGE_DATE}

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
