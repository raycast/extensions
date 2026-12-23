# Google Books Changelog

## [Recent Searches, Find More + Clearer Errors] - {PR_MERGE_DATE}

- Require a free Google Books API key, since Google now rejects most searches without one, with setup steps beside the key field
- Explain why a search failed, such as a rejected key or a used-up quota
- Load more books as you scroll, instead of stopping at 20
- Find more books by the same author, publisher or category from any book's actions
- Pick up a recent search when you open Search Books, and remove one or clear them all
- Type a query as an argument before opening Search Books
- Show what's being searched while results load, and say so when nothing is found
- Clear the search to clear the results too, without leaving your current view
- Start each new search with every category showing
- Show or hide the sidebar with ⌘⇧D
- Copy a cover's URL with ⌘⇧U, since ⌘⇧C also copied the cover itself
- Keep an earlier download when you save the same cover again, and copy the new file's path
- Add a Debug Logging preference

## [Detail Sidebar, Grid Views & Code Reorg] - 2026-02-20

- feat: toggleable detail sidebar in List view showing book metadata
- feat: switchable views — List & Grid
- feat: "View Book Cover"
- feat: Allow user to add Google Books API key to avoid throttling
- refactor: reorganize code into `views/`, `actions/`, and `utils/` directories
- refactor: replace all emojis with Raycast Icon equivalents
- refactor: extract shared `BookActionSections` component for consistent actions across views
- refactor: improved API access efficiency by reducing requested data
- fix: correct singular/plural in section subtitles ("1 book" vs "2 books")
- fix: rate limiting due to API changes
- deps: update dependencies to latest versions

## [Modernize + Filter + Add CHANGELOG] - 2025-05-26

- modernize: use latest Raycast config
- feat: filter results by category
- feat: use Raycast's `useFetch` hook to benefit from some caching
- docs: add this CHANGELOG

## [Initial Version] - 2022-01-24
