# Hyperduck History

Raycast command that lists the links sent to this Mac with [Hyperduck](https://sindresorhus.com/hyperduck).

## How it works

Hyperduck for Mac keeps its link history in its shared preferences file:

```
~/Library/Group Containers/group.com.sindresorhus.Hyperduck.shared/Library/Preferences/group.com.sindresorhus.Hyperduck.shared.plist
```

The command reads the `history` and `isHistoryEnabled` keys with `plutil`, on this Mac. It changes Hyperduck's data in one case only: when history is off and you confirm **Turn on History**, it sets `isHistoryEnabled` to true. The only network use is the site icon of each link: Raycast gets it from your favicon provider (Raycast settings), which receives the site's domain.

Hyperduck keeps only its most recent links (30 in the history checked on 2026-11-10). The extension copies each link into Raycast local storage when the command opens, so older links stay searchable after Hyperduck drops them. Those links show a tray icon.

## Widget

**Recent Links** shows the latest links (up to 12) above Root Search. Add it with the Raycast command **Manage Widgets**. It needs Raycast 2.16 or later.

- Click a link, or press ⌘1 to ⌘9, to open it in the browser. The action panel (⌘K) also has Copy URL.
- ↵ opens the Hyperduck History command. When the card shows only one link, ↵ opens that link.
- When Hyperduck's history is off, ↵ opens the command, where you can turn it on.
- The widget reads the list and never changes it. Links removed in the command stay out of the widget.
- Raycast reloads the widget when the card shows, and every 5 minutes while Raycast is hidden.

## Requirements

- Hyperduck for Mac with history turned on. Hyperduck's history is off by default. When it is off, the command shows **Turn on History** (↵). Hyperduck saves only the links that arrive after you turn it on.
- macOS can ask whether Raycast may access data from other apps. Allow it, or the command shows "Could not read Hyperduck history".

## Actions

| Action           | Shortcut |
| ---------------- | -------- |
| Open in browser  | ↵        |
| Copy URL         | ⌘↵       |
| Paste URL        | ⌘⇧V      |
| Open with…       | ⌘O       |
| Remove from list | ⌃X       |
| Clear list       | ⌃⇧X      |
| Turn on History  | ↵        |

Turn on History shows only when Hyperduck's history is off.

Remove and Clear ask before they change anything. They change only this extension's list, not Hyperduck's own history. A removed link that Hyperduck no longer has cannot come back.
