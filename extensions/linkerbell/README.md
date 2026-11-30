# LinkerBell

Open links in the right browser profile or an open window, and search your open tabs and bookmarks, with
[LinkerBell](https://www.linkerbell.app), the free browser picker for Mac.

## Setup

1. Install [LinkerBell](https://www.linkerbell.app/download) (free, macOS 26 or later) and start it once.
2. Run any command. Type `lb` to find them all, or give them your own alias or hotkey in the launcher's settings.

The first time you search tabs, bookmarks or windows, macOS asks whether your launcher may control LinkerBell. Allow
it once. If you said no, the command shows where to change it.

## Commands

| Command                       | What it does                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Open Link with LinkerBell** | Shows the LinkerBell picker for a link: the argument, the selected text, the clipboard, or the front tab of Chrome or Safari.                        |
| **Open Link in Profile**      | Lists your browser profiles and browsers. ↩ opens the link there, ⌘↩ in a new window, ⌘⇧↩ privately where the browser supports it.                   |
| **Search Tabs**               | Searches the open tabs of Chrome, Safari and other Chromium browsers. ↩ jumps to the tab, ⌘O opens its address in another profile.                   |
| **Search Bookmarks**          | Searches the bookmarks of all browser profiles (Chromium browsers, Safari, Firefox, Zen). ↩ opens one in its profile, ⌘↩ in a new window.            |
| **Browser Windows**           | Lists open windows of Chrome, Safari and other Chromium browsers with their profile and tab count. ↩ brings one to the front, ⌘↩ opens a link in it. |
| **New Window**                | Opens an empty window in a profile, or starts a browser.                                                                                             |
| **LinkerBell Settings**       | Opens LinkerBell's settings.                                                                                                                         |

Search profiles by browser and profile name together, like `brave work`.

## Privacy

The extension reads LinkerBell's status file (`~/Library/Application Support/LinkerBell/state.json`: profiles,
browsers, open windows) and asks the running app for tabs and bookmarks when you open a search. Nothing is stored, and
nothing leaves your Mac. "Front tab" asks macOS once for permission to read Chrome's or Safari's current address.

## Tinycast

The extension also runs in [Tinycast](https://tinycast.dev), which installs it from the Raycast Store.
