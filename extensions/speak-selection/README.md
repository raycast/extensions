# Speak Selection Shortcut

Toggle the macOS keyboard shortcut for reading selected text aloud.

Enable the reading shortcut only when you need it. Select text in an app and press your configured shortcut, usually Option-Esc. The command never reads the selection or changes your voice or shortcut.

## How to use it

Run **Toggle Speak Selection Shortcut** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Read & Speak** and look for **Speak selection**.

## Compatibility

Uses private Universal Access functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/-spch638/mac)
