# TinyClip for Raycast

Make the videos selected in Finder small enough to send. The smaller copy goes to the clipboard, ready to paste. The original isn't changed.

## Setup

This extension needs the free TinyClip app, which runs on macOS 14 or later and does the converting. [Download TinyClip](https://github.com/yosofbadr/tinyclip/releases/latest) and move it to your Applications folder.

The first time you run a command, macOS asks whether Raycast may control Finder. The extension needs this to see which files are selected. If you said no, turn it on in System Settings > Privacy & Security > Automation.

## Commands

- **Compress Video** lists where a video can go and how it will look there. Type a number to get it under that many megabytes. The destination you used last is listed first.
- **Compress Video for Email**, **for Discord** and **for WhatsApp** start converting straight away. Give the one you use most a hotkey.

If nothing is selected in Finder, the commands use a video file you have copied.

TinyClip reads the videos macOS can open. MKV, WebM and AVI are not supported.

## Settings

**Your Size Limit**, in the settings of Compress Video, keeps a size of your own in the list, such as 15 MB for a work mail server.

## Logos

The logos are trademarks of their owners and only show where a video is going. TinyClip isn't affiliated with or endorsed by these services. The logo files come from [Simple Icons](https://simpleicons.org).

## Development

`npm test` skips the tests that run TinyClip's own forecast unless you first run these at the top of the TinyClip repository:

```sh
swift build -c release --product tinyclip
scripts/make-clips.sh /tmp/tinyclip-clips
```
