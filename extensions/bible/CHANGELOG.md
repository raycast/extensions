# Bible Search Changelog

## [Add large type, fix bugs] - {PR_MERGE_DATE}

- Show the selected passage in large type over the screen with `Cmd+L` (macOS only)
- Fix multiple references (e.g. "Deuteronomy 17:15, 17") being merged into one passage
- Fix missing chapter numbers for verses that don't start a chapter
- Fix "Open at undefined" when showing cached results
- Show an error instead of "No Results" when BibleGateway can't be reached
- Cancel outdated searches while typing
- Recognise a version in selected text after a line break or extra spaces
- Warn when the version argument isn't recognised
- Hide the copyright line when there's no copyright text

## [Security update] - {PR_MERGE_DATE}

- Fixed a security issue in a component the extension relies on
- Kept the copy shortcut working with the latest version of Raycast

## [Remember last used version] - 2025-11-04

- Remember the Bible version between searches (and remove the default version setting)
- Update dependencies

## [New option, bug fix] - 2025-10-14

- Add option to show passages as separate list items
- Clarify copyright option wording
- Fix bug in searching with selected text when launched via a hotkey
- Simplify README, remove fluff
- Update screenshots

## [Windows support and enhancements] - 2025-10-13

- Support for Windows
- Remove "Press Enter to search" option. Searches are now always triggered on query change.
- Update bible versions data
- Don't include copyright in copied text
- Bug fixes in the React component causing undesired re-renders
- Upgrade to latest Raycast API and dependencies
- Remove dependency on `axios` (use native fetch) and unused `node-html-parser`
- Decouple parsing from display formatting

## [Search via selection] - 2023-12-23

- Search the bible using the selected text of the foreground application.
  Pro tip: Assign a keyboard shortcut to the command (like Ctrl+Cmd+Option + B)
  to easily trigger the look up of selected references.
- Add default bible version extension setting
- Add optional reference and version arguments to the Bible Search command
- Update to latest raycast tooling and API

## [Update available bible versions] - 2023-12-02

- Update the list of available bible translations using `scripts/updateBibleVersions.js`

## [Options for results and copied text] - 2023-10-04

- Add options to disable references and copyright in the search results and copied results

## [Enhancements] - 2022-12-15

- Fix issue with search not working smoothly.
- Update supported bible versions data

## [Initial Version] - 2022-04-24

- Search the bible by entering passage references
- Copy passages to your clipboard, or paste them into the foreground app
