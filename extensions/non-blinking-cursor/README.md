# Non-Blinking Cursor

Toggle a steady text insertion point in Mac apps that support the non-blinking cursor preference.

Keep the text cursor still while reading or recording a demo. Apps that draw their own insertion point may ignore this preference.

## How to use it

Run **Toggle Non-Blinking Cursor** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Motion** and look for **Prefer non-blinking cursor**.

## Compatibility

Uses private libAccessibility functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchla3c4f1da/mac)
