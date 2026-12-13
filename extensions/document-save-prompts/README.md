# Document Save Prompts

Toggle whether supported Mac apps ask to keep changes when you close an edited document.

With this setting on, supported apps ask whether to keep edits when you close a document. With it off, those apps can save changes automatically. The command never opens, saves or closes a document.

## How to use it

Run **Toggle Document Save Prompts** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Desktop & Dock → Windows** and look for **Ask to keep changes when closing documents**.

## Compatibility

Uses the global Desktop & Dock preference. The command leaves managed settings and host-specific overrides alone. Apps that manage their own save prompts may behave differently. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlp1119/mac)
