# Changelog

## [Windows support] - {PR_MERGE_DATE}

- Search and clone repositories on Windows with Ctrl-based action shortcuts.

## [Clone in Cursor] - 2026-12-29

- Choose Cursor or VS Code Insiders as your clone editor in preferences. VS Code remains the default.

## [Fix Live Repository Search] - 2026-12-10

- Enable debouncing in Raycast's Node runtime so typing or changing filters triggers repository searches instead of leaving the command stuck on "Searching GitHub…"

## [Filters, Friendlier Errors and Fresh Icons] - 2026-12-09

- Filter by language, owner, stars and forks from the Actions panel; picks appear as qualifiers in the search bar and are remembered between launches
- Removed the Include Forks preference: pick Forks → Include Forks from the Actions panel instead, and it stays on
- Sort results by stars, forks or recent updates from the search bar dropdown
- Launch with an optional search query argument
- Show "Searching GitHub…" instead of "No Results" while a search runs
- Explain failed searches, with actions to retry, search on GitHub, open preferences or copy the error
- Replace action icons with GitHub Octicons, group actions under headings, and fix the "Open in" favicons; add DeepWiki and drop the defunct Glitch
- Clear visited repositories from the History section, with a confirmation
- Copy Repository URL is now ⌘⇧C and Copy Name with Owner ⌘⌥C, matching Raycast's standard copy shortcuts
- Cache results so repeated searches return instantly, and match visited repositories case-insensitively
- Update to Raycast API 2, replace Octokit with the built-in `fetch`, and add optional debug logging of searches and their results

## [Bug fixes and stability] - 2026-03-26

- Fix typo in toast: "visted" → "visited"
- Move error toasts out of render into `useEffect` to avoid render-phase side effects
- **useRepositoryReleases:** Add effect cleanup to prevent state updates after unmount; handle null repository response and invalid `nameWithOwner`; clear releases on error/restart; normalize caught errors to `Error`
- **useVisitedRepositories:** Fix race when visiting multiple repos quickly by using functional `setState` updater

## [Updates] - 2024-07-31

- Updated (dev) dependencies, code cleanup
- Bugfix for not being able to browse the repository releases ([#12808](https://github.com/raycast/extensions/issues/12808))

## [Filter Preferences] - 2024-02-02

- Add preference `users`, used to filter results to specific users/organisations
- Add preference `includeForks`, used to include forks in the results
- Add preference `additionalFilters`, used to supply additional static query that is added to the GitHub search

## [Preferences] - 2023-03-10

- Add preference `baseUrl`, used for connecting against a GitHub Enterprise instance

## [Metadata] - 2022-03-23

- Added changelog, screenshots and categories for better discoverability

## [Initial Version] - 2021-10-22
