# Menu Bar Window Fill

Toggle whether dragging a Mac window to the menu bar fills the available desktop.

Move a window near the top of the display without accidentally filling the desktop. Filling a window keeps it on the current desktop. The command leaves full-screen mode alone.

## How to use it

Run **Toggle Menu Bar Window Fill** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Desktop & Dock → Windows** and look for **Drag windows to menu bar to fill screen**.

## Compatibility

Requires macOS 15 or later and **Displays have separate Spaces**. Uses the Window Manager preference for this gesture. The command leaves other tiling and Spaces preferences alone. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchl118087b0/mac)
