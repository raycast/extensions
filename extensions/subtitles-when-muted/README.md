# Subtitles When Muted

Toggle automatic subtitles when you mute your Mac or turn the volume all the way down.

Keep following dialogue when you mute a video. This changes the automatic subtitle rule in compatible players and leaves your current volume alone. The video needs a subtitle track.

## How to use it

Run **Toggle Subtitles When Muted** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Captions** and look for **Show when muted**.

## Compatibility

Uses private libAccessibility functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac)
