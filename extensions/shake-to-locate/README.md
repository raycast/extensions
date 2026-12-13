# Shake to Locate

Toggle the macOS setting that enlarges the pointer when you shake the mouse or move quickly on a trackpad.

Keep the pointer at a steady size while drawing or recording a demo. Turn the feature back on to find it quickly on a large display.

## How to use it

Run **Toggle Shake to Locate** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Display → Pointer** and look for **Shake mouse pointer to locate**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac089/mac)
