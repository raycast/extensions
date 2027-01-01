# Raycast Extension for CCF-DDL

[CCF-DDL](https://github.com/ccfddl/ccf-deadlines) is a collaborative repository for renowned CCF conferences. This extension allows you to search for conferences in CCF-DDL and open them in your browser.

## Search CCF Conferences

Search downloads the [CCF-DDL catalog](https://ccfddl.com/conference/allconf.json) in a single request. It displays saved results immediately and refreshes them when they are at least an hour old. Press **⌘R** to refresh at any time. If the refresh fails, your saved results remain available.

The detail view shows the nearest upcoming abstract or paper deadline in local time across all editions and rounds. **Open Conference Website** opens that edition’s website. If there is no upcoming deadline, the view shows the latest listed edition.

## Upcoming Deadlines

On macOS, open **Search CCF Conferences**, select a conference, and choose **Follow Conference**. A star marks each series you follow. Press **⌘⇧F** to follow or unfollow the selected conference.

Add **Upcoming Deadlines** in **Manage Widgets**. The widget shows the next abstract or paper deadline across all editions and rounds of each followed series. It lists up to 12 deadlines, soonest first. Times are local to your computer. Hover over the time for the full timestamp or open the row to visit that edition’s website.

The widget checks only the files for conferences you follow and reuses successful downloads for an hour. **Stale** marks cached dates when a refresh fails. A warning icon identifies conferences that could not be loaded alongside other results. Use **Reload Deadlines** to retry. The widget skips unannounced dates, invalid times, and unknown time zones. It treats AoE as UTC-12 and applies Pacific daylight saving time to PT.

## Features and Roadmap

- [x] ⏰ Fetch latest data from CCF-DDL
- [x] 🔍 Search for conferences with detailed information
- [x] Search reuses the saved catalog between refreshes.
- [ ] Search Bar filtering by Research Area
- [ ] Sort by DDL Date
- [ ] AI Extension support
- [ ] Add acceptance rate data
- [ ] UI improvements
