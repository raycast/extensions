# Trackpad Scroll Inertia

Toggle momentum scrolling so a Mac trackpad can coast or stop as soon as you lift your fingers.

Stop precisely at a row in a spreadsheet, then switch back to gliding through long pages. This affects trackpad scrolling and leaves the scroll direction alone.

## How to use it

Run **Toggle Trackpad Scroll Inertia** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Pointer Control → Trackpad Options** and look for **Use inertia when scrolling**.

## Compatibility

Requires a built-in or external Apple trackpad. Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac899/mac)
