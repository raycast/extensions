# Search Router Changelog

## [Custom Shortcuts] - {PR_MERGE_DATE}

- Add multiple triggers to a custom search engine and find them in Browse Search Engines.
- Open fixed web links with a trigger alone, including multiple links in separate tabs.

## [Feature] - 2026-10-21

- Browse Search Engines: Add primary action to search with selected search engine
- Browse Search Engines: Merge aliases display into primary trigger

## [Feature] - 2026-10-07

- Add a configurable first-token search engine prefix, including support for bare triggers while reserving `@` for site searches

## [Add bang tips and support bang aliases] - 2026-10-02

- Add search tips to the query form as there is a lot of empty space there on the form.
- Add shortcut aliases such as `!w`, `!gm`, `!so`, and `!r` for searches and `@` site filters.

## [Feature] - 2026-09-30

- Allow custom search engines to override built-in engines that use the same trigger

## [Fix Missing Query Prompt on Shortcut Launch] - 2026-08-16

- Fix the issue where executing the command "Search the Web" via a shortcut key would bypass the ability to enter a search query altogether (because the `query` argument is no longer required). It now shows a query form when "Search the Web" is launched from a keyboard shortcut, while preserving fallback search.

## [Bug Fixes & Improvements] - 2026-06-03

- Fix fallback search support — `query` argument is no longer required, so the command works when launched as a Raycast fallback search
- Fix missing `await` on `showToast` in `setAsDefault`
- Move `safeOpenUrl` into `search.tsx` so `utils.ts` has no Raycast dependency (fixes `npm run download-kagi-bangs` crash)
- Fix generated export name in `download-kagi-bangs.ts` (`builtinSearchEngines` was exported as `searchEngines`)
- Update bang list
- Update packages

## [Make Windows Compatible] - 2025-12-16

- Update action shortcuts for Windows compatibility

## [Feature] - 2025-12-15

- Added support for multiple search URLs for custom search engines

## [Make Windows Compatible] - 2025-11-11

- Update package.json to include Windows platform compatibility

## [Feature] - {2025-10-09}

- Added custom search engines functionality

## [Fixed & Improvements] - 2025-04-02

- Removed Kagi-specific search bangs
- Added URL validation
- Improved fallback behavior
- Updated latest Kagi bangs

## [Feature & Improvements] - 2025-03-26

- Added fuzzy search to "Browse Search Engines" for better search engine discovery
- Improved search experience with weighted results based on shortcut, name, and domain
- Added domain tags to search engine list for better visibility
- Added keyboard shortcuts for copying search engine shortcut (⌘⇧S) and domain (⌘⇧D)
- Implemented site-specific search (snaps) with new @bang (e.g., "search term @gh" to search site:github.com)
- Updated metadata images

## [Fixes & Bits] - 2025-03-25

- Migrated bangs to [Kagi's Bang](https://help.kagi.com/kagi/features/bangs.html) from DuckDuckGo's Bang
- Now supports `!chatgpt` for chatgpt and `!ppx` for perplexity and more

## [New Additions] - 2025-03-15

- Added support for opening root domain when search query is empty

## [Initial Release] - 2025-03-05

- Implemented DuckDuckGo !Bangs search functionality directly in Raycast
- Added support for searching specific websites using bang shortcuts (e.g., `!g`, `!w`, `!t3`)
- Created "Search the Web" command for handling queries with or without bangs
- Added "Browse Search Engines" command to view and manage available search engines
- Included ability to set default search engine for queries without bangs
- Made sure the extension supports Raycast Fallback Commands
