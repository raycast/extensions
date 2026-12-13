# Horizontal Text Preference

Toggle the macOS preference for horizontal text in languages that also use vertical writing.

Switch the preferred reading direction for supported text layouts. A change is most visible in apps and languages that offer vertical text. It leaves your input source alone.

## How to use it

Run **Toggle Horizontal Text Preference** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Display** and look for **Prefer horizontal text**.

## Compatibility

Uses private libAccessibility functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/unac089/mac)
