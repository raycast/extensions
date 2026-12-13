# Background Sounds Auto-Stop

Toggle whether macOS stops Background Sounds when the screen locks, the screen saver starts or your Mac sleeps.

Choose whether sounds should continue when you step away. The command only changes the automatic stop rule. It leaves the current sound, volume and timer alone.

## How to use it

Run **Toggle Background Sounds Auto-Stop** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Audio → Background Sounds** and look for **Turn off background sounds when your Mac is not in use**.

## Compatibility

Requires Background Sounds on macOS. Uses the private HearingUtilities framework and checks the relevant methods before changing the preference. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchl3061cdc6/mac)
