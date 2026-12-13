# Screen Flash Alerts

Toggle visual alerts that flash the Mac screen when an alert sound occurs.

Use visual alerts when you might miss a sound. **When enabled, alerts can cause the screen to flash.** The command changes the setting without playing a test alert.

## How to use it

Run **Toggle Screen Flash Alerts** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Audio** and look for **Flash the screen when an alert sound occurs**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac611/mac)
