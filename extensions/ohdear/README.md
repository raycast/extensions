# Oh Dear for Raycast

Check uptime and response times as soon as you open Raycast. [Oh Dear](https://ohdear.app) gives you two widgets and a command to find any monitor.

## Response Times

See whether your sites are up and how quickly they respond. Choose the last hour, six hours, or 24 hours. Click a chart to open the uptime report.

![Response Times shows spatie.be at 277 ms and the Flare homepage at 34 ms](media/response-times.jpg)

**Charts** shows up to four monitors at once. Switch to **Compact List** to see up to nine. Both layouts refresh every five minutes.

![Compact List shows uptime and response times for spatie.be, the Flare homepage, and dots.spatie.be](media/compact.jpg)

Green means the monitor is up. Orange means it's up but slower than your performance threshold. Red means it's down. Gray means the result is pending or unknown.

## Open Issues

See outages first, followed by other failures and warnings. Click an issue to open the report that explains what went wrong. The widget refreshes every minute and hides snoozed checks by default.

Want to see the sites that passed, too? Open **Edit Widget Settings** and turn on **Include healthy monitors**. The widget lists up to 12 rows, with issues first. Each green row shows how many enabled checks passed for that site within your filter.

![Open Issues shows broken links on spatie.be and passing checks for freek.dev and mailcoach.app alongside Response Times](media/open-issues.jpg)

## Search Monitors

Run **Search Monitors** and type a name, address, or tag. Here, searching for `flare` finds the Flare homepage, API, and docs.

![Search Monitors shows four passing results and one pending result for flare](media/search-monitors.jpg)

Press **Enter** to open the most urgent issue, or the monitor itself if there are no issues. To open a specific report, press **⌘ K** on macOS or **Ctrl K** on Windows and choose **Check Reports**.

## Get started

1. [Install Oh Dear from the Raycast Store](https://www.raycast.com/oh-dear/ohdear). Widgets need Raycast 2.16 or later on macOS or Windows.
2. Run **Search Monitors**. Sign in to Oh Dear in your browser, pick one team, choose the monitors to share, and click **Allow access**. Both widgets use the same read-only connection. You don't need an API key.
3. Run **Manage Widgets**, search for **Oh Dear**, and add **Response Times**, **Open Issues**, or both.
4. Select **Response Times**, open the action panel with **⌘ K** or **Ctrl K**, and choose **Edit Widget Settings**. Pick at least one monitor or tag, choose a display, and select **Save Widget Settings**.

**Open Issues** starts with all the monitors you shared. To see only production outages, edit that widget's settings, leave **Monitors** empty, select your production tag under **Include Tags**, choose **Uptime** under **Checks**, and turn off **Include warnings**.

**Upgrading from Show Sites?** Run **Search Monitors** to sign in once. The extension no longer uses your API token. Add or remove monitors in Oh Dear.

## Missing a monitor?

- If you can find it in **Search Monitors**, check the widget's filters. **Response Times** needs an HTTP, TCP, or ping monitor with uptime enabled. Pinned monitors come first, then matching tags, up to 12 monitors. Use **⌘ ⇧ ↓** or **Ctrl Shift ↓** for the next page, or **Make Larger** for more room.
- If it's missing from search, open [Connected apps](https://ohdear.app/user/connected-apps) in the team you connected. Choose **Edit access** for Raycast, update the selection, and refresh the widget.
- To switch teams, sign out of Oh Dear in Raycast's extension settings and run **Search Monitors** again. Choose the new team and set up its widgets. To disconnect, revoke Raycast's access in **Connected apps**.
