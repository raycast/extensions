# Browser History Changelog

## [Speed up Open Site] - {PR_MERGE_DATE}

- Open Site now updates its suggestions on every key press instead of waiting for a pause in typing. It reads the history once when it opens, so pages visited after that appear the next time you open it.
- Open Site no longer copies the browser's history and icon databases to the temporary folder: it reads them in place, even while the browser is open.
- Open Site now ranks all matches among the 20,000 most recently visited pages, not only the 500 most visited matches, so short queries find recent sites better.

## [Add Open Site command and Windows support] - 2027-01-01

- Added the Open Site command, which works like a browser address bar: it ranks visited sites by match, frequency and recency, opens typed addresses directly and searches the web for anything else. It uses the Chromium browser and profile you used last, including Yandex Browser, Opera GX, Cốc Cốc, 360 Speed, QQ Browser and Sogou Explorer.
- Added Windows support for Chrome, Edge, Brave, Vivaldi, Opera, Comet, Helium, Firefox and Zen in Search Browser History.
- Changed the "Open in Comet" shortcut to ⌘⇧M, as ⌘⇧C is also "Copy URL".

## [Fix Firefox profiles without .default-release] - 2026-12-29

- Fixed the search failing with `TypeError: The "path" argument must be of type string` when the Firefox profile folder does not end in `.default-release` (older, refreshed, Beta, Nightly, ESR, Developer Edition or newly created profiles). The default profile from Firefox's `profiles.ini` / `installs.ini` is used instead.
- With Firefox enabled but no Firefox profile folder, the search now shows the "not installed" message instead of failing.

## [Fix Firefox and Zen history results] - 2026-12-29

- Fixed never-visited bookmarks showing up in Firefox and Zen history results.
- Fixed an unreadable Zen profile file breaking the history search.

## [Add Roar browser support] - 2026-12-27

- Added Roar history search support, using its first space or a custom profile path.

## [Add Zen browser support] - 2026-12-24

- Added Zen history search support, using the most recently updated default profile or a custom profile path.
- Fixed the last visit date computed for Firefox history.

## [Fix Search With Special Characters] - 2026-11-11

- Fix: searching history for text with an apostrophe failed with an SQL error
- Fix: `%` and `_` in a search now match literally instead of acting as wildcards

## [Fix Helium history path] - 2026-11-09

- Fixed Helium browser not being detected: the default profile path used the product name (`Helium`) but the browser stores its data under the bundle ID (`net.imput.helium`).

## [Add Helium browser support] - 2026-05-27

- Added Helium history search support.

## [Add Dia, Comet and ChatGPT Atlas browser support] - 2025-11-08

- Added Dia history search support.
- Added Comet history search support.
- Added ChatGPT Atlas history search support.
- Update new tab action to use native `open` command instead of AppleScript.

## [Enhancement] - 2025-03-31

- Add a `search in browser` action when no search history is available.
- Update dependencies.

## [Fix for Safari] - 2024-12-05

- Fixed Safari history search.

## [Add Searching by URL and Title] - 2024-10-18

- Added support for searching history by URL, alongside the existing title.

## [Add Sidekick browser] - 2024-02-10

- Added Sidekick history search support.

## [Enhancement] - 2023-04-19

- Make it possible to force historic links to open in the originating browser as opposed to forcing either the default or a specific one.

## [Add Arc, Opera, Iridium and Orion browser, custom profile support & custom default open in browser] - 2022-12-16

- Added Arc history search support.
- Added Opera history search support.
- Added Iridium history search support.
- Added Orion history search support.
- Added ability to specify custom path to browser history database file to use custom profile's history files.
- Added ability to specify default open in action for browser history items without having to change default browser.
- Added keyboard shortcut for each 'Open in' action.

## [Initial Version] - 2022-12-13

- Added Chrome, Firefox, Safari, Edge, Brave and Vivaldi history search support.
