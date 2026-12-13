# Spring-Loaded Folders

Toggle whether pausing over a folder while dragging a file opens the folder on your Mac.

Drag through nested folders without dropping the file, or keep folders closed while you pass over them. The spring-loading delay stays as you set it.

## How to use it

Run **Toggle Spring-Loaded Folders** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Pointer Control** and look for **Spring-loading**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac899/mac)
