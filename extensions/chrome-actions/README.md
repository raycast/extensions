# Chrome Actions

Arc-style actions for Google Chrome, in one searchable Raycast palette.

**Goal: ease the migration from Arc to Chrome.** Arc is in maintenance mode, and its best tab actions (split view, pin, duplicate, copy URL as Markdown, Little Arc) are things you reach for all day. This extension puts them one hotkey away in Chrome.

Give the **Chrome Actions** command a hotkey in Raycast, press it, and type to filter.

**Searching tabs:** just start typing in the same command. Matching subcommands appear first, with open tabs across all windows listed below them. Press Enter to switch to a tab, or use its actions to copy its URL, copy as Markdown, open as an app window, or close it. Matching **bookmarks** (all profiles, including synced account bookmarks) and **history** are listed after the tabs, each with actions to open, copy the URL, copy it as Markdown or open it as an app window. If nothing matches, press Enter to open the URL or search Google in your browser.

## Actions

| Action | In Arc | How it works in Chrome |
| --- | --- | --- |
| Split View With… | | Splits the current tab, then loads the page you pick into the new pane |
| Pin or Unpin Tab | ⌘D | Chrome's Tab menu |
| Toggle Vertical Tabs Sidebar | ⌘S | Chrome's View menu (Collapse/Expand Vertical Tabs) |
| Mute or Unmute Site | | Chrome's Tab menu |
| Bookmark This Tab | ⌘D | Chrome's Bookmarks menu |
| Bookmark All Tabs | ⇧⌘D | Chrome's Bookmarks menu |
| Open Bookmark Manager | ⌥⌘B | Chrome's Bookmarks menu |
| Duplicate Tab | | Chrome's Tab menu |
| Move Tab to New Window | | Chrome's Tab menu |
| Reopen Closed Tab | ⇧⌘T | Chrome's File menu |
| Open Current Tab as App Window | ⌥⌘N (Little Arc) | Chrome `--app` window without tabs or address bar |
| Copy Current Tab URL | ⇧⌘C | Reads the active tab |
| Copy Current Tab URL as Markdown | ⌥⇧⌘C | Reads the active tab, copies `[title](url)` |
| New Window / New Incognito Window | ⌘N / ⇧⌘N | Chrome's File menu |
| Close Other Tabs | — (Arc's ⇧⌘K clears unpinned tabs) | Chrome's Tab menu, asks first |
| Close Tabs to the Right | | Chrome's Tab menu, asks first |

**Search** covers open tabs, bookmarks and history; opening a page that is already open switches to its tab. For tabs: Enter switches to it, ⌥Enter selects or deselects tabs, and ⌃X closes the selected tabs (or the highlighted one).

**Remove Duplicate Tabs** closes tabs that share a URL (ignoring #fragments), keeping the active one or the first.

**Split View With…** lets you choose the second page: open tabs first, then bookmarks, then history, or type a URL or search. Choosing an open tab loads its URL in the new pane (the original tab stays open).

Standalone commands (each can be assigned its own hotkey): **Split View With…**, **Copy Current Tab URL**, **Copy Current Tab URL as Markdown**, **Pin or Unpin Tab**, **Toggle Vertical Tabs Sidebar**, **Open Current Tab as App Window**, and **Duplicate Tab**.

Use the **Browser** preference in extension settings to target Google Chrome, Chrome Canary, Brave, Edge, or Chromium.

## How it works

Most actions click a menu item in Chrome through System Events instead of sending keystrokes. That keeps them working when another app owns the same global shortcut. Arc, for example, registers Option+Command+N (Little Arc) system-wide, which is also Chrome's split view shortcut.

* Items with a key equivalent (split view, reopen closed tab, new window) are found by that shortcut, so they work in any Chrome language.
* Items without one (pin, duplicate, move to new window, close other tabs) are found by their English menu title, so they need Chrome set to English.

## Setup

Raycast needs permission to control Chrome: System Settings > Privacy & Security > Accessibility (and Automation, if prompted).

## Not covered

Arc concepts that Chrome has no equivalent for: Spaces (use Chrome profiles or tab groups), the Archive, Boosts and the Command Bar. Tab search in this command covers the basic Command Bar job of finding and switching tabs.

## Development

```
npm install
npm run build
npm run dev
```

**Restore Closed Tabs** reopens tabs closed through this extension (single closes, Close Old Tabs, duplicates, site and merge closes), grouped by batch. With several profiles, tabs reopen in their original profile.

**Copy Tabs as Markdown** copies every tab of the front window as a Markdown list; in Search, ⌘⇧C copies all selected tabs.

**Close Tabs from This Site** closes every unpinned tab on the current site after a confirmation (also ⌃⇧X in Search).

**Merge Windows** gathers the tabs of extra windows into one window per profile. Chrome cannot move tabs, so they reopen and reload; pinned tabs and incognito windows are left alone.


**Group Tabs with AI** asks Raycast AI to cluster your open tabs by topic (needs Raycast Pro) and lists them group by group. Switch to a tab, copy a group as Markdown, or close a whole group (closed tabs can be restored). Chrome can't reorder tabs or create tab groups from outside, so this is a view, not a rearrangement of the tab strip.
