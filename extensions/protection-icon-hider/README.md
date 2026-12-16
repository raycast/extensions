# Protection Icon Hider

Since macOS 27.3, the menu bar shows a **System & App Protection Override** icon whenever an app can control your Mac, which is every launcher, window manager or automation tool you use, Raycast included. This extension hides that icon, from Raycast, with no extra app to install.

## Commands

| Command | What it does |
| --- | --- |
| **Hide Protection Icon** | Covers the icon and keeps it covered. It also runs in the background every minute to bring the hider back after a restart of your Mac or of Raycast, an update of the extension, or a crash. |
| **Show Protection Icon** | Stops covering the icon. It shows again right away, and stays until you hide it again. |
| **Toggle Protection Icon** | Hides the icon if it shows, shows it if it is hidden. Handy with a hotkey. |
| **Protection Icon Status** | Shows whether the icon is hidden and what stops it from being hidden, with actions to fix it, restart the hider and copy diagnostics. |

## Setup

1. Run **Hide Protection Icon**.
2. If Raycast doesn't have it yet, macOS asks for access: in **System Settings ▸ Privacy & Security ▸ System & App Protection Override**, turn on **Raycast**. The hider needs it to find the icon in the menu bar, and starts hiding it right away.
3. On a MacBook with a camera housing in the menu bar, macOS can show the icon as a Live Activity around the camera, which no app can cover. In **System & App Protection Override**, open the details of each app and turn off **Live Activity**: the icon then moves to the menu bar, where it is hidden.

Allow **Background Refresh** for Hide Protection Icon if Raycast asks, so the icon stays hidden after a restart.

## How it works

- A small native helper, built from the Swift code in this extension, asks the Accessibility API where the icon is. macOS shows it in one of three forms: a Live Activity pill among the menu bar items, the same activity around the camera, or a plain status item when Live Activities are off.
- It puts a borderless window over the icon. The menu bar is see-through, so no fixed color would match: the window server fills the window with mirrored copies of the empty menu bar right beside the icon. The helper never receives those pixels, so it needs no Screen Recording access.
- Covering the icon would leave an empty space where it was. macOS doesn't let any app remove or move this icon, so the helper closes the gap on screen instead: the items to its left are shown moved right by the icon's width, live, over its spot. A click on one of them is passed on to the real item, which opens its menu.
- The helper checks for the icon five times a second, follows it when menu bar items move, and takes the cover away when the icon or the menu bar goes (full screen, auto-hide). Clicks on the hidden spot are ignored.
- The helper runs in the background, as part of Raycast, until you run Show Protection Icon or quit Raycast. It uses no CPU worth mentioning and has no Dock or menu bar icon of its own.

The icon is covered, not removed, and no app's permissions change.

## Good to know

- While the icon is hidden, the menu bar won't tell you that an app is controlling your Mac. Check **System & App Protection Override** in System Settings to see which apps can.
- Raycast is one of the apps the icon lists, since the hider reads the menu bar through it.
- With **Close the Gap** on (the default), a click on an item to the left of the icon is passed on to it: a left click presses it, a right click or Control-click asks for its menu. The menu opens where that item really is, one icon further left, and those items can't be rearranged with ⌘-drag. Run Show Protection Icon to rearrange them, or turn the preference off to leave an empty space instead.
- A sharp line in the wallpaper right behind the icon can show a visible break.
- The cover uses `CABackdropLayer`, the layer behind macOS's own blur effects. It is checked before use, and falls back to a blur if a later macOS changes it.

## Credits

The approach and the menu bar code are adapted from [Protectionless](https://github.com/stephenrobles/Protectionless) by Stephen Robles, released under the MIT License. If you'd rather have a standalone app, use Protectionless.
