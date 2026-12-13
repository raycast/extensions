# Option-Drag Tiling

Toggle the Option key shortcut for tiling windows as you drag them on your Mac.

With this setting enabled, hold Option while dragging to preview a tile before the pointer reaches the screen edge. The two edge-drag settings remain unchanged.

## How to use it

Run **Toggle Option-Drag Tiling** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Desktop & Dock → Windows** and look for **Hold ⌥ key while dragging windows to tile**.

## Compatibility

Requires macOS 15 or later and **Displays have separate Spaces**. Uses the Window Manager preference for this gesture. The command leaves other tiling and Spaces preferences alone. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchl118087b0/mac)
