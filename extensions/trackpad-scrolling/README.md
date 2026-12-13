# Trackpad Scrolling

Toggle two-finger scrolling on the Mac trackpad while keeping pointer movement and clicks available.

Avoid accidental page movement when using the trackpad for precise pointing. Run the same command to restore scrolling. This keeps your scroll direction and tracking speed.

## How to use it

Run **Toggle Trackpad Scrolling** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Pointer Control → Trackpad Options** and look for **Use trackpad for scrolling**.

## Compatibility

Requires a built-in or external Apple trackpad. Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac899/mac)
