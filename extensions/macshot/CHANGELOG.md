# macshot Changelog

## [History Browser, Translation and Fixes] - {PR_MERGE_DATE}

- Add `Recent Captures` command to browse captures and copy, edit, paste, save or preview them, and copy or save several at once
- Add `Open from Clipboard` command
- Add `Copy Last Capture` command
- Add `Capture and Translate` command with an optional target language
- `Open File` accepts multiple files, and skips unsupported items in a Finder selection instead of rejecting all of them
- `Open File` accepts ICNS files, and no longer accepts AVI, MKV, WMV and MPEG files, which macshot can't open
- Offer to install macshot with Homebrew, or open its download page, when a command needs it and it isn't installed
- Wait up to 10 seconds for macshot to launch
- `Stop Recording` no longer launches macshot when it isn't running
- Return to the app you were using after cancelling a capture or stopping a recording, unless macshot opens a window
- Write the extension name as "macshot", like the app does
- Rename `Show History` to `Open History in macshot`
- Improve command descriptions, and add subtitles and keywords so commands are easier to find
- Requires Raycast 2.18.1 or later

## [New feature] - 2026-07-06

- Add open (in editor) command

## [Initial Version] - 2026-06-23

- Add simple Raycast commands for macshot URL scheme actions.
