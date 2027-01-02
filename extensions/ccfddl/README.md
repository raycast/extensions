# Raycast Extension for CCF-DDL

[CCF-DDL](https://github.com/ccfddl/ccf-deadlines) is a collaborative repository for renowned CCF conferences. This extension allows you to search for conferences in CCF-DDL and open them in your browser.

## Search CCF Conferences

The list shows the nearest deadlines first, followed by conferences without an upcoming deadline. Use the menu beside the search field to sort by **Conference Name** or **Next Deadline**. You can combine a research area, a CCF rank and **Followed Only**. Choose **Clear Filters** to keep your sort order and show all conferences again.

Search and the widget share the [CCF-DDL catalog](https://ccfddl.com/conference/allconf.json) and reuse each download for an hour. Search displays saved results immediately and refreshes them when they expire. Press **⌘R** to refresh at any time. If the refresh fails, your saved results remain available.

Each research area has its own icon. Hover over a conference name to see its full title. The list highlights deadlines within 24 hours in red and other deadlines within seven days in orange. Later dates appear in blue. Hover over a date to see the submission stage and exact local time.

The detail view shows the nearest upcoming abstract or paper deadline in local time across all editions and rounds. Select the linked conference name or press **Return** to open that edition’s website. If there is no upcoming deadline, the view shows the latest listed edition. Icons identify each field in the left column. The event dates and location appear above the acceptance history.

## Acceptance History

The acceptance history appears at the bottom of the detail view, with the newest reported year first. Each row shows the number of accepted papers out of all submissions and the acceptance rate in green. Select a blue paper count to open its source. Some conferences and years have no reported data.

Search loads [CCF-DDL’s acceptance statistics](https://ccfddl.com/conference/allacc.json) alongside the catalog and reuses them for 24 hours. You can browse deadlines while the statistics load. If the download fails, the detail view labels any saved statistics. Press **⌘R** to refresh both files.

## Upcoming Deadlines

On macOS, open **Search CCF Conferences**, select a conference, and choose **Follow Conference**. A star marks each series you follow. Press **⌘⇧F** to follow or unfollow the selected conference.

Add **Upcoming Deadlines** in **Manage Widgets**. The widget shows the next abstract or paper deadline across all editions and rounds of each followed series. It lists up to 12 deadlines, soonest first. A purple **A** marks an abstract deadline and a blue **P** marks a paper deadline. Each row shows the conference abbreviation and local time. Hover over the badge or time to see the edition, stage and full local timestamp. Open the row to visit that edition’s website.

The widget reads the shared catalog and filters it locally. It skips the download when you follow no conferences and never requests acceptance statistics. A warning icon marks stale dates or missing conferences. Hover over the time for details. Use **Reload Deadlines** to retry. The widget skips unannounced dates, invalid times, and unknown time zones. It treats AoE as UTC-12 and applies Pacific daylight saving time to PT.

## Features and Roadmap

- [x] ⏰ Fetch latest data from CCF-DDL
- [x] 🔍 Search for conferences with detailed information
- [x] Search reuses the saved catalog between refreshes.
- [x] You can filter by research area, CCF rank and follow status.
- [x] You can sort by deadline or conference name.
- [ ] AI Extension support
- [x] You can view historical acceptance rates.
- [ ] UI improvements
