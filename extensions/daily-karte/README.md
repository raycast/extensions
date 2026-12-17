# Daily Karte

Daily Karte is an activity-card journal that syncs with the [Daily Karte Web app](https://dailykarte.web.app).

- **Record Activity** lets you record completed activities from a searchable gallery and create or edit your activity cards.
- **Today** shows your timeline and activity totals, and lets you edit saved records.
- **This Week** displays the current Monday through Sunday as a full-width activity calendar.
- **Daily Karte Charts** displays today's hourly activity breakdown, this week's daily totals, and top activity trends in a Root Search widget.
- **Daily Karte Timeline** arranges today's activities into an icon-composed chronological timeline in a Root Search widget.
- **Daily Karte Today** shows today's totals and recent activities in a Root Search widget.

## Sign in

You need a Google account. Open any command and continue with Google, using the same account as the Web app to access your existing cards and records. You do not need to enter Firebase project IDs or OAuth client IDs.

Raycast manages your Google authorization. You can sign out through Raycast's OAuth settings.

## Add the widgets

Open **Manage Widgets** in Raycast and add any of the Daily Karte widgets:

- **Daily Karte Charts**: Shows a **Today** hourly activity chart (timed minutes per local hour), a **This Week** daily totals chart (Monday–Sunday with an elapsed daily average reference line), and weekly trend charts for up to 10 top activities.
- **Daily Karte Timeline**: Shows up to 12 of today's activities left-to-right in chronological order as icon tiles with time windows and durations.
- **Daily Karte Today**: Keeps the classic row view showing today's record count, total estimated time, and up to 11 recent activities (newest first).

If you're signed out, select a widget and press Return to sign in with Google. Untimed activities count toward record totals, and notes stay private to the journal.

Press Return to open **Today**, **This Week**, or (when empty) **Record Activity**. Press Command-K to switch commands or refresh manually. Raycast also refreshes widgets every 15 minutes while hidden.

## Activity widgets

Add **Daily Karte Day Mosaic** or **Daily Karte Activity Overview** in **Manage Widgets**. **Daily Karte Today** is unchanged. The new widgets use the same Google sign-in as the existing extension. Press Enter to open a detailed view, and use ⌘1/⌘2 to switch between Mosaic and Overview.

- **Day Mosaic**: the first card page starts with today's estimated time and the most relevant four-hour bands. Icons show the largest activity in each local clock slot. The expanded view puts every band in time order; unlogged slots, future time, and untimed entries are marked separately.
- **Activity Overview**: today's largest categories, sorted by share of recorded duration, are on the left. Three horizontal stacked bars on one duration scale are on the right. Every percentage uses today's full logged duration, not only the top categories. Press Enter for the full week and all activity categories. Hover over a daily bar for the duration breakdown; overlapping records are additive and untimed entries do not add minutes.

For Day Mosaic, Raycast fits three list rows per page at quarter width, six at half, and nine from three-quarter width. For any compact card, use ⌘⇧↑/↓ to page through its native items, or open the full chart.

The two visualization widgets read only the fields needed to draw the charts. They do not create or edit activities or fetch notes. Overlapping records contribute to each activity’s estimated duration, but count once for time coverage.

## Record activities

Each gallery tile shows an activity's icon, name, and default duration. Select a tile and press Return to adjust the ending time, duration, and optional note before saving. A blank duration records the activity without a time estimate. Ending times cannot be in the future.

You can create cards with a name, built-in icon or custom emoji, color, and optional default duration. Card changes apply to future recordings. Existing records retain their historical names and appearance.

Compatible neighboring records merge using the same five-minute rule as the Web app. A stale editor refuses to overwrite a record changed on another device.

If a save response is lost, retrying an unchanged form confirms the previously submitted result, including merged neighbors. Changing the form values starts a new save attempt. In an empty gallery, Return creates your first card.

## Review your day and week

Today switches between Timeline and By Activity and remembers your last selection. It shows the current local day's record count and estimated duration total. Select a timeline record to edit its ending time, duration, or note.

This Week shows colored half-hour activity blocks. Today's column is highlighted. Dots mark untimed records, and a plus marks overlapping activities. You can use the Web app to review earlier weeks.

Both clients use your machine's local timezone. Daily totals count records by their ending date, while calendar blocks show the time they overlap. Durations are estimates and may overlap.

## Shortcuts

| Shortcut  | Action                                                                                     |
| --------- | ------------------------------------------------------------------------------------------ |
| Return    | You record the selected activity, edit the selected timeline record, or refresh This Week. |
| Command-N | You create an activity card in Record Activity.                                            |
| Command-E | You edit the selected activity card in Record Activity.                                    |
| Command-P | You switch Today's view.                                                                   |
| Command-R | You refresh Record Activity or Today.                                                      |

## Data and connectivity

The extension reads and writes your account's cards and records through the Daily Karte Firebase service. It requires an internet connection and does not provide offline writes. Raycast retains authorization and the selected Today view. Commands keep loaded activity data in memory. Raycast saves the last rendered widget on disk and may show it while refreshing.

Record Activity and Today show empty results only after a successful load. If a request fails, they show a connection error with a retry action.

## License

The extension's platform code uses MIT. Its `daily-karte` npm dependency retains PolyForm Noncommercial 1.0.0, and those terms apply to the shared core. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) contains the required notice and preserved dependency license.
