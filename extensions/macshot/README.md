# macshot Raycast Extension

Take screenshots and recordings with [macshot](https://github.com/sw33tLie/macshot), translate text on screen, and browse your capture history.

## Requirements

- macshot. If it isn't installed, commands offer to install it with Homebrew or open its download page
- macshot's `macshot://` URL scheme enabled in macshot Settings (it is by default)
- macshot 4.2.0 or later for `Capture and Translate` and for editing captures from `Recent Captures`

## Recent Captures and Copy Last Capture

macshot keeps its history in its own app container, which macOS protects. If Raycast can't read it, allow access when macOS asks, or give Raycast Full Disk Access in System Settings > Privacy & Security and restart Raycast. Full Disk Access applies to all of Raycast, including its other extensions. Both commands only read the history. Editing a capture in macshot updates it there.

`Open History in macshot` opens macshot's own history overlay and needs no extra permission.

## Open from Clipboard

Copied files open directly. A copied image is first saved to a private temporary folder so macshot can open it, and is deleted the next time you run the command after an hour.
