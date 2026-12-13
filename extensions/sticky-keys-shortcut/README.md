# Five-Shift Shortcut

Toggle the five-press Shift shortcut for Sticky Keys without changing whether Sticky Keys is active.

Disable accidental activations while playing a game or using repeated Shift presses. When the shortcut is enabled, five presses of Shift toggle Sticky Keys.

## How to use it

Run **Toggle Five-Shift Shortcut** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Keyboard → Sticky Keys options** and look for **Press the Shift key five times to toggle Sticky Keys**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlae61a6de/mac)
