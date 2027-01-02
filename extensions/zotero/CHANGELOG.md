# Zotero Changelog

## [Recent Papers Widget] - {PR_MERGE_DATE}

- The optional Recent Papers widget reopens PDFs and items from Search Database in Zotero. You can clear its local history without changing your search order.
- Search Database now uses Zotero’s red Z in both light and dark themes. The new icons use distinct filenames to avoid reusing the old magnifying glass.

## [Skip RSS Feeds] - 2026-12-07

- Leave items from subscribed RSS feeds out of the search index. They were listed as My Library items and, with enough feed entries, made Search Zotero hit the 100 MB memory limit on every launch ([#34222](https://github.com/raycast/extensions/issues/34222))

## [Custom CSL Styles and Note Output] - 2026-11-06

- Added an optional custom CSL file source and an explicit Note output option for note-based styles. Existing installations continue to use the selected installed style and bibliography output.
- Custom styles can use bundled Simplified Chinese and Japanese locale data for dates and terms, while retaining their own locale overrides.

## [Resolve Relative Linked PDFs] - 2026-11-06

- Resolve `attachments:` paths using the linked attachment base directory of the matching Zotero profile, for both primary and secondary PDFs
- Leave relative links unresolved when no unambiguous matching profile is available, instead of opening a path from another data directory

## [Fix Reference Export] - 2026-10-24

- The reference and BibTeX export actions no longer copy or paste an empty reference, and no longer report "Copied to Clipboard" / "Pasted to App" when generating the reference failed. They now show why it failed instead, e.g. a missing Better BibTeX CSL JSON file, a missing CSL style, or an entry that isn't in the export

## [Open Secondary PDF] - 2026-09-22

- Added an "Open Secondary PDF" action (`⌘⇧↵`) for references with more than one pdf, e.g. supplementary material saved under the same entry. With exactly two pdfs it opens the secondary one directly (with Open in System Viewer and Show in Finder below it); with more it shows a list of the remaining pdfs, each with Open PDF, Open in System Viewer, and Show in Finder

## [Order Empty Results by Last Opened] - 2026-09-21

- Added an "Order by Last Opened" preference. When it is on and the search is empty, entries you opened most recently are shown first and the rest follow by date added. Tracking covers opening a PDF, the Zotero entry, or the original link, and survives a cache rebuild

## [Show PDF in Finder] - 2026-09-14

- Added a "Show PDF in Finder" action on references with a PDF, so you can reveal the file on disk in Finder without copying the path

## [Docs] - 2026-09-10

- Updated the README to document fuzzy search, the "Search by BibTeX Citation Key" preference, group libraries, the collection filter, and the 100-result limit

## [Group libraries, fuzzy search, and BibTeX-key search] - 2026-08-30

- Search now uses a subsequence fuzzy finder (fuzzysort) instead of near-exact matching, so typing `qsim` finds "Quantum Simulation". Results are ranked by how well they match, and the most recent items show for an empty query.
- Added a "Search by BibTeX Citation Key" preference. With it on, typing a citation key like `smith2020quantum` returns that item.
- Group libraries are now supported. By default only your personal library is searched, so a paper shared to a group no longer shows up twice. Use the new "Configure Group Libraries" action (`⌘L`) to pick which groups to include.
- Items in group libraries now open in Zotero. The `zotero://` links use the `/groups/<groupID>/` path for group items, so pressing Enter opens them instead of doing nothing.
- Selecting a collection now filters the whole library before the 100-item cap. Collections are matched by their library and key, so two collections that share a name (or a key across libraries) stay separate, and the dropdown labels them so you can tell them apart. The dropdown lists collections from your personal library and any group libraries you have included.
- Large libraries no longer run out of memory while searching. Matching long fields such as abstracts and notes no longer grows the heap on every keystroke.

## [Fixes] - 2026-07-17

- Fix "Worker terminated due to reaching memory limit: JS heap out of memory" crash on large libraries when browsing or running broad searches: the command rendered every matching item (the whole library on an empty query, or hundreds/thousands for a broad query), and Raycast's per-item detail + action list grows the command worker's memory until it is killed. Results are now capped at 100 rendered items (the section header shows "Top 100 — refine your search to see more" when capped), which keeps the render footprint bounded. Follow-up to #29478 / #29250

## [Fixes] - 2026-07-16

- Prevent a memory spike and cache corruption when several searches run at once (e.g. fast typing right after opening the command): database opens are serialized, the data rebuild is de-duplicated so concurrent searches share one build, and the cache is written atomically (temp file + rename) so an interrupted or interleaved write can no longer leave a truncated cache that crashes on the next launch. Follow-up to #29478 / #29250
- Fix a memory leak in the collections dropdown: the database opened by `getCollections` is now closed after use

## [Fixes] - 2026-07-16

- Fix "Worker terminated due to reaching memory limit: JS heap out of memory" crash on large libraries by loading only the metadata tables the search needs into `sql.js` (with their indexes) instead of the entire database, which is dominated by the full-text index. See #29250
- Avoid re-copying and re-opening the database on every keystroke: the cache is now validated against the database file's mtime, and the temporary database copies are written to per-invocation paths in the extension support directory and removed as soon as they are read

## [Features] - 2026-04-20

- Add "Copy PDF Path" action (`⌘⇧,`) to copy the full filesystem path of the attached PDF to the clipboard

## [Fixes] - 2026-04-12

- Fix duplicate collection names in dropdown by using DISTINCT query, preventing React duplicate key warnings

## [Features] - 2026-04-05

- Add "Open PDF in System Viewer" action to open the attachment with the system's default viewer

## [Features] - 2026-03-23

- Add Pandoc Citation Key copy and paste actions
- Support Zotero 7/8 native Citation Key from `zotero.sqlite` (no `better-bibtex.sqlite` required)

## [Fixes] - 2026-03-02

- Fix "No data found" error with Zotero 7+ when Better BibTeX is enabled: `better-bibtex.migrated` (renamed from `better-bibtex.sqlite` by Zotero 7's migration) is now recognised as a valid citation key source
- Fix crash when `better-bibtex.sqlite` / `better-bibtex.migrated` are both absent (graceful fallback instead of unhandled ENOENT)
- Fix detail panel crash for items without a PDF attachment (`item.attachment.key` was accessed unconditionally)
- Improve database error messages to show the actual error instead of a generic "Corrupt sqlite db!" string

## [Features] - 2025-12-08

- Add search through the notes
- Update "Open PDF" priority to select the "Primary" PDF (oldest attachment)

## [Fixes] - 2024-04-03

- If there are no results to a search, display "No Results" rather than "Type something...".

## [Fixes] - 2024-03-17

- Update zotero-better-bibtex database path and schema

## [Enhancements] - 2023-11-21

- Add action to copy PDF URL

## [Enhancements] - 2023-08-11

- Add icons for preprints and patents

## [Enhancements] - 2023-07-29

- Make open PDF as default action but fallback to "Open in Zotero" if PDF not available
- Make cache period a preference

## [Enhancements] - 2023-07-20

- Make open PDF as default action
- Add dropdown filter for collections
- Update logo and icons

## [Enhancements] - 2023-03-07

- Updated logo
- Updated list icons for various types of references included in Zotero (thesis, book, book chapter, journal article, etc.) so that they match the icons used in Zotero desktop app

## [Added screenshots] - 2022-11-17

## [Features] - 2023-02-22

- Added: Action to copy title to Clipboard, with keyboard shortcut `⌘.`
- Added: Action to copy authors to Clipboard, with keyboard shortcut `⌘⇧.`
- Added: Action to copy DOI to Clipboard (when available), with keyboard shortcut `⌘⇧D`
- Added: Action to copy Zotero URL to Clipboard, with keyboard shortcut `⌘⇧C`
- Changed: _Open Original Link_ Action shortcut to `⌘⇧O`
- Fixed: Corrected publication date format
- Fixed: Not showing both URL and DOI when DOI is available

## [Features] - 2022-06-08

- Add additional CSL formats
- Use independent CSL formats from extension directly rather than relying upon installed ones only
- Querying much more complex and complete now. Adds support for searching title, abstract, tags, date and authors. Different words are searched independently in OR sense. AND search is also supported by replacing "spaces" with "+" chars.

## [Features] - 2022-05-25

- Adds Action to copy reference citations using CSA styles to Clipboard
- Adds Action to copy bibtex entry for reference to Clipboard
- Adds Action to paste reference citations using CSA styles to frontmost Application
- Adds Action to paste bibtex entry for reference to frontmost Application
- Adds an empty view
- Adds support to use spaces in tag names when querying
- fix: update cache if relevant extension preferences have been updated

## [Features] - 2022-05-16

- Added local sqlite database support

## [Fixes] - 2021-11-10

- Changed icon sizes
- Corrected command name

## [Initial release] - 2021-10-18
