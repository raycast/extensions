# Close Windows on Quit

Toggle whether macOS closes an app’s windows when you quit, so they stay closed the next time you open it.

Start with a clean window when reopening an app, or allow supported apps to restore their windows. This changes the rule for future quits. Running the command leaves every open app and window alone.

## How to use it

Run **Toggle Close Windows on Quit** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Desktop & Dock → Windows** and look for **Close windows when quitting an application**.

## Compatibility

Uses the global Desktop & Dock preference. The command leaves managed settings and host-specific overrides alone. Apps that manage their own window restoration may behave differently. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchlp1119/mac)
