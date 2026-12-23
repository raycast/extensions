# RayDocs Changelog

## [Working Links in Tables] - {PR_MERGE_DATE}

- Fixed links in API tables showing as raw Markdown, so types and methods such as `AuthorizationRequest` are now clickable
- Fixed types such as `Promise<void>` showing HTML codes in tables, and links to section overview pages opening a page that doesn't exist
- The icon table in Icons & Images now shows the icons, and Utilities pages open at their current address instead of a missing page
- Search ranks page titles first, then headings inside pages, and no longer matches on the URL
- Type a search term next to the command in Raycast root search to open straight to the results
- Functions, Icons and React hooks now list the pages in that section instead of showing only a title
- Raycast AI now links to the pages it used and says when the docs don't cover a question, with more suggested prompts to try
- Updated the extension icon
- The section filter now remembers your choice the next time you open the command
- Failure messages now offer Copy Error
- Added a Debug Logging preference that shows each page request and cache lookup in the console
- Updated dependencies

## [Section Filtering, Offline Cache, and Markdown Actions] - 2026-09-17

- Filter the list by documentation section with a new dropdown, and tell sections apart at a glance — each one now has its own icon and colour
- Once a page has been opened, it reappears instantly from a local cache and refreshes in the background
- Frequently opened pages rise to the top of their section
- Added "Copy Markdown URL" (⌘⌃C) and "Copy as Markdown" (⌘⇧M), which copies the rendered page text — served straight from a local copy for a page you read recently, and falling back to that copy when the docs cannot be reached
- Added "Refresh Docs" (⌘R) to fetch the table of contents again on demand
- A failed load now explains what happened and offers a retry instead of showing an empty list, and a failure while cached pages exist keeps showing them
- Fixed page descriptions rendering as a broken one-cell table; they now read as a lead-in quote
- Fixed property tables being replaced by a large warning block — they now link to the exact section of the published documentation
- Fixed code samples being rewritten: image paths inside fenced blocks and inline code are left untouched
- Fixed raw HTML links leaking into the page as unrendered tag soup

## [Documentation Preview and AI Integration] - 2025-02-28

- Add inline documentation preview
- Implement AI-assisted documentation lookup

## [Upgrade dependencies to newest versions] - 2024-02-29

- Implement absolute paths

## [Added RayDocs] - 2023-03-21

Initial version code
