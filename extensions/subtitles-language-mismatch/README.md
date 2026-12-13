# Subtitles for Other Languages

Toggle automatic subtitles when a video’s language differs from your preferred Mac language.

Follow videos in another language without choosing subtitles every time. A compatible player and a subtitle track are required. Your preferred language stays the same.

## How to use it

Run **Toggle Subtitles for Other Languages** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Captions** and look for **Show automatically when languages don’t match**.

## Compatibility

Uses private libAccessibility functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac)
