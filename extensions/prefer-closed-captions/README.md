# Closed Caption Preference

Toggle the preference for closed captions or SDH over standard subtitles during video playback.

Choose caption tracks with speaker names and sound cues when available. This sets which track macOS prefers. Use the player’s subtitle control to show or hide subtitles.

## How to use it

Run **Toggle Closed Caption Preference** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Captions** and look for **Prefer closed captions and SDH**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac)
