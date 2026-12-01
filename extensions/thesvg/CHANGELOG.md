# theSVG Raycast Extension Changelog

## [Flags, UI icons and refresh] - {PR_MERGE_DATE}

- Add `Search Flags` command (263 flags, default, square and circle variants, alias search by country, ISO code and emoji)
- Brand icon search no longer lists flags; use `Search Flags` for those
- Flag search only lists flags that ship the chosen shape, and both new commands offer Retry when loading fails
- Store description now mentions flags and UI icons
- Add `Search UI Icons` command (1,189 icons, 7 looks, search by title and tags)
- Both new commands copy SVG, JSX, img tag, data URI and URL
- Add a Show Details screen (Cmd+Y) to Search Flags and Search UI Icons: a large preview with description, tags and links, step through looks or shapes (Cmd+Shift+Left and Right), Compare All Looks (Cmd+Shift+C) and, for UI icons, Browse Similar Icons (Cmd+Shift+S)
- Add Save SVG to Downloads, Desktop or a chosen folder (new Save Folder preference), Paste SVG into the frontmost app, Copy as CSS Background and Copy as Markdown Image to both new commands
- UI icons use 8 small grid cells, render crisp previews in every look on light and dark themes, open on a compact Essentials set, and show a sample glyph for each look in the dropdown
- Search Flags can also copy the flag emoji, the country code and the country name
- Add a Primary Action preference to both new commands (Copy SVG or Show Details), Copy jsDelivr CDN URL, and icon totals in the search bar
- Fix 404s on direct and CDN URLs for variants such as wordmarkDark: URLs now come from the real file path of each variant
- Fix flags that rendered blank in the grid (clip paths Raycast cannot draw are removed from previews)
- Update the icon count to 8,000+
- Refresh the extension icon

## [Windows support] - 2026-09-25

- Add support for Windows platform
- Add `Grid` view, preference and action to toggle the layout
- Improve keyboard shortcuts
- Bump all dependencies to the latest

## [Update icon count] - 2026-09-24

- Icon count in the description and search placeholder now says 7,400+

## [1.1.0] - 2026-04-12

### Fixed

- Resolved 404 API error caused by static export migration (switched to static JSON + direct SVG fetching)

### Added

- Copy as JSX React component (`Cmd+Shift+J`)
- Copy as HTML `<img>` tag (`Cmd+Shift+H`)
- Copy as Data URI for inline embedding (`Cmd+Shift+D`)
- Copy hex brand color (`Cmd+Shift+X`)
- Alias-based search (e.g. search "Toutiao" finds "Jinritoutiao")

### Updated

- Icon count updated to 5,600+ (from 4,000+)
- Category count updated to 100+ (from 56)
- Client-side search and filtering with registry caching

## [Initial Version] - 2026-03-09

- Search 4,000+ brand SVG icons with category filtering
- Copy SVG markup to clipboard with one shortcut
- Quick copy command (no-view) for instant access
- Preview icon details with variant list and SVG source
- Copy CDN and jsDelivr URLs
- Configurable default variant (brand color, mono, light, dark)
