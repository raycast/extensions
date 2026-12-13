# Dim Flashing Lights

Toggle automatic dimming of video that contains flashing or strobing lights in supported Mac apps.

This setting applies to supported video playback. It may miss some flashing content. The command reports the preference and does not show a flashing preview.

## How to use it

Run **Toggle Dim Flashing Lights** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Motion** and look for **Dim flashing lights**.

## Compatibility

Requires Apple silicon and compatible video. Uses private libAccessibility functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlc03f57a1/mac)
