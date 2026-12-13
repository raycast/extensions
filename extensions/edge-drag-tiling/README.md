# Edge Drag Tiling

Toggle window tiling when you drag a Mac window to the left or right edge of the display.

Stop windows snapping to the side when you move them between displays. The menu bar gesture and the Option key shortcut have their own settings.

## How to use it

Run **Toggle Edge Drag Tiling** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Desktop & Dock → Windows** and look for **Drag windows to left or right edge of screen to tile**.

## Compatibility

Requires macOS 15 or later and **Displays have separate Spaces**. Uses the Window Manager preference for this gesture. The command leaves other tiling and Spaces preferences alone. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchl118087b0/mac)
