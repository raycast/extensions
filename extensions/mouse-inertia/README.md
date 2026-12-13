# Mouse Scroll Inertia

Toggle momentum scrolling for supported mice such as the Magic Mouse.

Choose whether a scroll keeps moving after you lift your finger. A mouse with momentum scrolling is needed to feel the difference. Third-party mouse drivers may override macOS.

## How to use it

Run **Toggle Mouse Scroll Inertia** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Pointer Control → Mouse Options** and look for **Use inertia when scrolling**.

## Compatibility

Requires a mouse that supports momentum scrolling. Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac899/mac)
