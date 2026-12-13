# Subtitles on Skip Back

Toggle temporary subtitles when you skip back to catch a line of dialogue on your Mac.

In a compatible player, skip back up to 30 seconds to see the line you missed. The video needs a subtitle track. The other automatic subtitle rules stay as you set them.

## How to use it

Run **Toggle Subtitles on Skip Back** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Captions** and look for **Show on skip back**.

## Compatibility

Uses private libAccessibility functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac)
