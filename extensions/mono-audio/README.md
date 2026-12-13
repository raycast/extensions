# Mono Audio

Toggle mono audio on your Mac to hear both stereo channels through either earbud.

Use one earbud without losing sounds panned to the other side. Run the command again to return to stereo. Your volume and output device stay the same.

## How to use it

Run **Toggle Mono Audio** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Audio** and look for **Play stereo audio as mono**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac611/mac)
