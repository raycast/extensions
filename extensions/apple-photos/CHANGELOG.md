# Apple Photos Changelog

## [Browse] - {PR_MERGE_DATE}

- Items grouped by date as in Photos: Today, Yesterday, the days of the past week, then months
- Scroll for more: your latest items go back through your whole library, and search results come a page at a time
- More filters: Live Photos, Portraits, Selfies, Panoramas, Slo-mo and Time-lapse, your albums and the people you named
- Filenames and dates typed as `2024`, `2024-05` or `2024-05-17` match at once, while Photos searches
- Larger and Smaller Thumbnails (⌘+ and ⌘−), remembered between launches
- A List layout with each item's details beside it (preference Layout)

## [Preview and Details] - 2026-12-13

- Show Details (⌘I): the item larger, with its date, camera, lens and exposure, dimensions and size, place, people, albums, title and caption
- Show in Maps (⌘⇧M) for items with a location
- Quick Look plays videos, with your edits

## [Search Photos] - 2026-12-13

### Added

- Search Photos runs the search of the Photos app: people, places, scenes, text in pictures, dates, media types and matches by meaning, in the language Photos runs in
- A dropdown to show all items, photos, videos, screenshots or favorites
- Videos, with their length, in the grid and in Copy and Paste

### Changed

- Search Recent Photos is now Search Photos; with nothing typed it still shows your latest items
- Thumbnails come from the ones Photos keeps in the library: the grid opens at once, without exporting every photo
- Copy and Paste keep your edits, and keep a PNG a PNG
- Dates read in your language
- The number of recent items is a dropdown

### Fixed

- The latest items: the library query failed on current macOS and the fallback showed only some of them, in the wrong order
- Copied exports no longer pile up: only the latest few are kept
- A System Photo Library moved to another disk or renamed is found

## [Initial Release] - 2026-03-12

### Added

- **Search Recent Photos** command: Browse your most recent Apple Photos in a 3-column grid
- **Paste Recent Photo** command: Paste your most recent photo directly into the frontmost app
- Progressive thumbnail loading — photos appear in order as they generate
- Copy to Clipboard action (primary, ↵)
- Paste to [App] action (⌘↵) — shows the name of the frontmost app
- Open in Photos action (⌘O)
- Quick Look preview (⌘Y)
- Refresh action (⌘R)
- Configurable photo count preference (default: 24)
- Thumbnail caching — subsequent opens are instant
