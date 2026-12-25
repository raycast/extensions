# Cleanshot X Changelog

## [CleanShot X 5.0.3 parameters] - {PR_MERGE_DATE}

- Capture Fullscreen can now pick a display (1 = main) and show or hide the cursor
- Self Timer can now set the countdown length (1–99 seconds) and show or hide the cursor
- Record Screen at Preset opens without a pause and shows preset edits as soon as you return from Manage Recording Presets
- Annotate, Pin and Add Quick Access Overlay accept `file://` links and percent-encoded paths, and say when a file can't be found
- Annotate and Pin open the CleanShot X file picker when no image is selected in Finder
- Annotate, Pin and Add Quick Access Overlay use the files selected in Bloom when Bloom is in front, and name any files they skip from a mixed selection
- Browse Captures shows a file once, even after it is reopened in CleanShot X
- Browse Captures says so when Annotate can't open a capture, such as a GIF
- Record Screen at Preset names the displays a preset is too big for
- Open Settings lists the tabs in the same order and with the same names as CleanShot X
- Failure toasts now offer a Copy Error action
- Preset shortcuts now use Raycast's standard bindings

## [Browse Captures] - 2026-12-18

- Add new command to browse recent captures in a grid, with search by source app and window title
- Select a range of captures in the grid to copy or save them together
- Add new command to copy the most recent capture to the clipboard
- Add new command to open the folder where CleanShot X saves captures
- Add a preference to choose the shortcut that pastes a capture from the grid

## [New screenshots] - 2026-09-11

- Update screenshots to match the branding

## [Preset management commands] - 2026-03-04

- Add new commands to manage recording presets
- Add new command to record screen at a chosen preset resolution

## [Update app icon] - 2026-01-09

- Update icon for extension

## [Add new command] - 2024-06-19

- Add new command to capture area and send to Raycast AI Chat

## [Fix icons] - 2024-06-17

- Fix incorrect icon for restore-recently-closed command
- Update icon for extension

## [Add new commands and icons] - 2024-05-14

- Add open settings command
- Add open all uploads command to open https://cleanshot.cloud/ in browser
- New icons for all commands, created by CleanShot team

## [Update] - 2024-04-06

- Added support for selected Finder files to `Annotate`, `Pin` and `Add Quick Acess Overlay` commands

## [Update] - 2023-11-17

- Added documentation
- Added metadata images
- Updated dependencies

## [Update] - 2023-09-21

- Fixed a race condition where screenshot would be taken before the raycast window closes.

## [Add new commands and arguments] - 2023-09-07

- Added `Add Quick Access Overlay` command with a required filepath argument
- Added `Hide Desktop Icons` command
- Added `Show Desktop Icons` command
- Added optional `filepath` argument to `Annotate` command
- Added optional `filepath` argument to `Pin` command

## [Corrected title] - 2023-01-11

- Corrected the title of the extension to match the application.

## [Rename text recognition to Capture Text (OCR)] - 2022-11-30

## [Remove Dependency on Open Package] - 2022-09-02

- Use raycast builtin open command

## [Implement Open History feature] - 2022-09-01

- Implementing Cleanshot X 4.4+ history feature

## [Implement All in One feature] - 2022-03-27

- Implementing Cleanshot X 4.2.1+ all in One feature
