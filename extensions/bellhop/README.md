# Bellhop

See which apps have notifications waiting, protect the ones that matter, and clear the rest from Raycast. Use a hotkey for a routine clear or build a group for a specific part of your day.

| Peek without clearing | After a clear |
| --- | --- |
| ![Four sample apps with delivery ages and a lock on Reminders](media/peek.png) | ![A clear result showing the total and four app counts](media/cleared.png) |

*Examples use synthetic counts. No account, API key, or external service is required.*

> **Before you clear anything**
>
> Bellhop needs Full Disk Access for Raycast. It edits the current account’s private macOS notification stores and restarts notification services. Apple can change these formats. A clear is irreversible, and the database and archive files cannot be updated in one transaction. Use **Notification Diagnostics** and **Peek at Notifications** first.

## Set up

Bellhop is for macOS. Use Raycast 2.16 or later for the Root Search widgets. The native panel targets macOS 13 or later. Clearing also requires the system SQLite client and file-descriptor locking support in `/usr/bin/lockf`. The release was exercised on Apple silicon with macOS 27.3. Older store layouts are covered by fixtures.

1. Open **System Settings → Privacy & Security → Full Disk Access**. Enable Raycast only if you are comfortable granting that access to the host app.
2. Run **Notification Diagnostics**. If access still appears unavailable, quit and reopen Raycast. The checks do not restart services.
3. Run **Peek at Notifications**. Look for the expected apps and counts.
4. Open **Clear Notifications by App**. Highlight an app and use **⌘K → Always Keep This App** to protect it. Choose **Protect Apps…** to include an installed app with nothing waiting.
5. In **Raycast Settings → Extensions → Bellhop**, assign your preferred hotkey to **Clear Notifications**. The first clear asks for confirmation. Choosing **Allow and Clear** runs that clear and remembers the acknowledgement.

## Clear without repeated prompts

Enable **Always Clear** in **Raycast Settings → Extensions → Bellhop** to skip repeat confirmations for one app, selected apps, groups and **Clear All Notifications**. You can also reach the setting from **⌘K → Notification Tools → Clear Confirmation Settings** in the app picker. Turn it off to ask again. Hotkeys already run immediately after the first approval.

Always Clear is off by default. The first clear still requires **Allow and Clear**. With Always Clear on, pressing **Return** on a waiting app dismisses its notifications immediately, even if that app is protected. Group clears and Clear All still respect protection. Deleting groups and resetting saved data still require confirmation.

Bellhop dismisses delivered notifications. It does not change how future notifications are delivered. A widget filter does not silence an app, change its badge, or protect it from clearing.

## Choose a command

| Command | What it does | Respects protection |
| --- | --- | --- |
| **Clear Notifications** | Clears every unprotected sender. | Yes |
| **Clear Notifications by App** | Searches, filters, selects and manages individual apps. | Explicitly targeted apps can be cleared even when protected |
| **Clear Current App Notifications** | Clears the exact frontmost app. | Explicit override |
| **Clear Except Current App** | Preserves the frontmost app in addition to the usual protections. | Yes |
| **Clear Older Notifications** | Clears apps whose entire dated history is older than the configured cutoff. | Yes |
| **Clear Favorite Notification Group** | Clears just the eligible members of the favorite group. | Yes |
| **Notification Groups** | Creates groups, reviews their members and clears eligible apps. | Yes |
| **Peek at Notifications** | Shows counts, latest delivery ages and protection marks. | Read-only |
| **Show Last Notification Clear** | Replays the last recorded nonempty result with its timestamp. | Read-only |
| **Notification Statistics** | Shows local counts and activity charts. Reset affects only statistics. | No notification changes |
| **Notification Diagnostics** | Checks access, compatibility, service status and the last recorded timings. | Read-only |

The current-app commands stop if the frontmost app cannot be identified or Raycast itself is frontmost. Matching uses bundle identifiers without regard to case. An app and a helper with different identifiers are separate sources.

## Set up a widget in Root Search

Run **Manage Widgets** in Raycast and add any of the three Bellhop cards. Select a card with the arrow keys or right-click it. **⌘K** opens its actions. See [Raycast’s widget guide](https://manual.raycast.com/widgets) for resizing and positioning.

### Bellhop Notifications

The card starts with totals only. To follow just Mail and Calendar, for example, choose **Pin and Show Only Pins… → Mail**, reopen the card’s actions, then **Pin an App… → Calendar**. The card now excludes everyone else, including from its totals. Removing the last pin leaves an empty pinned view.

| Widget action | Use it to |
| --- | --- |
| **Filter by App…** | Show pins only, pins first, all apps, protected apps, unprotected apps or a saved group. Choosing a filter shows app names. |
| **Pin an App…** or **Unpin an App…** | Change widget membership without changing keep rules. The menu includes installed apps that are currently quiet. |
| **Move Pin to Top…** | Promote a sender and restore manual pin order. |
| **Hide an App…** or **Restore Hidden App…** | Exclude a sender across live filters or make it eligible again. Hiding a pinned sender also unpins it. |
| **Sort Apps…** | Choose pin order, notification count, recency or app name. |
| **Display Options…** | Switch between rows and tiles, hide quiet pins or hide delivery times. |
| **Show Totals Only** | Keep the current filter but hide app names on the card. |

In widget settings, **Clicking an App** can open the app’s filtered Bellhop list, toggle a pin in place, or open the installed app. These actions never clear notifications. The list passes up to 12 entries to Raycast. Smaller widths may show fewer. The full list is always available through **Review Notifications**.

### Bellhop Counts

Displays waiting, ready, protected and app totals. Use **Count Which Apps** to follow the main widget’s filter, show pinned apps only, or count all non-hidden sources. Ratios are omitted if a delivery count is unknown.

### Bellhop Activity

Charts recorded notifications cleared, runs, or both over 7 or 30 days. These are historical totals across Bellhop, independent of live widget filters. This card does not read the notification stores.

Live cards refresh while visible every 15 seconds by default. Choose 30 seconds, one minute or manual refresh instead. Bellhop does not schedule hidden polling. Raycast can display its last saved card briefly on reopen.

## Protect and clear apps together

In **Clear Notifications by App**, filter by readiness, protection, selection or recency.

| Shortcut | Action |
| --- | --- |
| **⌘S** | Select or deselect the highlighted app. |
| **⌘Return** | Review selected apps, including those hidden by search or filters. With no selection, peek at notifications. |
| **⇧⌘Return** | Clear all selected apps. By default you can confirm or cancel. With **Always Clear** on, this happens immediately after setup. |

Single-app and selected-app clears override protection for that clear only. **Clear All Notifications** includes every unprotected app, including hidden rows. Cancelling a confirmation keeps your selection.

Use **⌘K → Protect Selected Apps** to extend protection for an hour, until the next local midnight or indefinitely. Bulk edits preserve longer rules. An individual edit can shorten a rule. Protection expires even if Raycast was closed.

Use **Save Selection as Group** or open **Notification Groups → New Group**. Review a group to see which apps are ready, protected or quiet. Every group clear rechecks membership and protections. A changed group requires a new review. New notifications from the targeted apps may arrive before the clear runs.

Choose **Make Favorite** to enable the dedicated group command. No favorite is selected automatically. Deleting a group does not delete notifications or change protection. Widget pins, favorite groups and keep rules remain independent.

## Age, feedback and history

**Clear Older Notifications** offers one hour, 24 hours (default) and seven days. Bellhop skips the entire app if any record is recent, undated, invalid or exactly at the cutoff. It also skips unidentified senders and apps with pending delivered archives. Their grouped data cannot be split reliably by time.

**Detailed** feedback uses a click-through native panel with up to eight app rows. A bell instead of a number means that macOS did not supply a count. A plus after a number marks a lower bound. The panel follows macOS appearance by default. Choose a light or dark appearance, a screen position and the display time in extension preferences.

**Private** removes app rows from floating panels. **Compact** uses a single-line HUD. **Silent** suppresses successful hotkey feedback. Warnings remain visible. The interactive lists and widget display settings are independent. Try **Notification Diagnostics → ⌘K** for sample clears, Peek and activity cards.

![A sample week of recorded clears and the four most active apps](media/week.png)

Statistics are enabled by default. Review lifetime counts, today, or the last 7 or 30 days. Charts count database records dismissed through Bellhop. They exclude uncounted archives. A replay shows a past result and cannot restore notifications. Older undated totals stay in the lifetime view only.

## Privacy and storage

- Bellhop runs locally. Its runtime does not send your data to a server or include external analytics.
- If the notification database is locked, Bellhop reports it as busy. It never copies the database to a temporary folder to get around a lock.
- Raycast local storage holds protection rules, group membership, widget filters, and the first-clear acknowledgement. A display-name cache lasts one hour.
- Statistics store bundle identifiers, counts, up to 30 local day buckets, the last nonempty clear and the latest operation timings. They omit message text, titles and sender names. Turning off statistics pauses collection. **Reset Statistics** removes the stored history after confirmation.
- Raycast can save a widget’s visible content on disk. Select **Show Totals Only** before sharing your screen. Private panel mode alone does not hide the widget.
- **Delivered Archive Backups** is off by default. If enabled, up to five recent runs of raw archives are kept under the extension’s support directory. They can contain private notification content. They are separate from statistics and are not a database backup. Turning the option off leaves earlier copies intact.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No permissions or unavailable stores | Run **Notification Diagnostics** and check Full Disk Access. Missing stores and unsupported schemas do not count as empty. |
| Some notifications remain | Check protected apps, the age cutoff and any archive warnings. A late filesystem failure can follow a successful database clear. |
| A rapid repeat looks stale | Enable **Restart all services on every general clear**. By default, successful background refreshes are reused for 11 seconds. Changes still refresh the visible UI. |
| Clearing takes longer than expected | Look at **Last recorded run** in Diagnostics. Slow clears show progress while macOS refreshes. Timings exclude Raycast startup and the final system repaint. |
| Pinned view is empty | Check **Show Quiet Pins**, hidden apps and the selected group. An empty or removed group never falls back to all apps. |
| Stored settings are unreadable | Refresh first. Use the matching reset action only if you intend to discard that set of rules, groups or widget preferences. |
| Another operation is running | Let it finish and try again. Bellhop serializes writes so overlapping invocations cannot overwrite each other. |
