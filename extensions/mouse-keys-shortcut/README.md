# Five-Option Shortcut

Toggle the five-press Option shortcut for Mouse Keys without switching keyboard pointer control itself.

Keep repeated Option presses from unexpectedly activating Mouse Keys. When the shortcut is enabled, pressing Option five times switches Mouse Keys on or off.

## How to use it

Run **Toggle Five-Option Shortcut** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Pointer Control → Mouse Keys options** and look for **Press the Option key five times to toggle Mouse Keys**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac899/mac)
