# Inline Predictive Text

Toggle the inline predictions macOS offers as you type in supported apps.

Hide suggested endings while writing or presenting, then bring them back. Inline predictions depend on app and language support. Autocorrection and spelling checks keep their own settings.

## How to use it

Run **Toggle Inline Predictive Text** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Keyboard → Text Input → Edit** and look for **Show inline predictive text**.

## Compatibility

Requires macOS 14 or later. Uses the system spell checker and a private AppKit method to change this preference. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlp2299/mac)
