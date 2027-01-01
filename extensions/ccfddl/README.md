# Raycast Extension for CCF-DDL

[CCF-DDL](https://github.com/ccfddl/ccf-deadlines) is a collaborative repository for renowned CCF conferences. This extension allows you to search for conferences in CCF-DDL and open them in your browser.

The extension uses CDN-based data fetching for improved performance, providing faster access to the latest conference information.

## Upcoming Deadlines

On macOS, open **Search CCF Conferences**, select a conference, and choose **Follow Conference**. A star marks each series you follow. Press **⌘⇧F** to follow or unfollow the selected conference.

Add **Upcoming Deadlines** in **Manage Widgets**. The widget shows the next abstract or paper deadline across all editions and rounds of each followed series. It lists up to 12 deadlines, soonest first. Times are local to your computer. Hover over the time for the full timestamp or open the row to visit that edition’s website.

The widget checks only the files for conferences you follow and reuses successful downloads for an hour. **Stale** marks cached dates when a refresh fails. A warning icon identifies conferences that could not be loaded alongside other results. Use **Reload Deadlines** to retry. The widget skips unannounced dates, invalid times, and unknown time zones. It treats AoE as UTC-12 and applies Pacific daylight saving time to PT.

## Features and Roadmap

- [x] ⏰ Fetch latest data from CCF-DDL
- [x] 🔍 Search for conferences with detailed information
- [x] ✅ Performance improvements using CDN for data
- [ ] Search Bar filtering by Research Area
- [ ] Sort by DDL Date
- [ ] AI Extension support
- [ ] Add acceptance rate data
- [ ] UI improvements
