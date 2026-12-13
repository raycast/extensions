# Oh Dear for Raycast

Check uptime and response times as soon as you open Raycast. [Oh Dear](https://ohdear.app) gives you two widgets and a command to find any monitor. The illustrations below use sample data.

## Response Times

Is checkout down or just slow? This widget shows the current uptime status alongside the last hour, six hours, or 24 hours of response times. Click a chart to open its uptime report.

![Response Times charts: Checkout is down and Docs is slower than its threshold](media/response-times.png)

**Charts** shows up to four monitors at once. Switch to **Compact List** to see up to nine. Both layouts refresh every five minutes.

![Compact List shows nine monitors in three rows, including a pending check](media/compact.png)

Green means the monitor is up. Orange means it's up but slower than your performance threshold. Red means it's down. Grey means the result is pending or unknown.

## Open Issues

See outages first, followed by other failures and warnings. Click an issue to open the report that explains what went wrong. The widget refreshes every minute and hides snoozed checks by default.

![Open Issues shows a checkout outage, three broken links on the blog, and a performance warning](media/open-issues.png)

## Search Monitors

Run **Search Monitors** and type a name, address, or tag. In this example, searching for the `production` tag brings Checkout to the top because it's down. Press **Enter** to open its uptime report.

![Search Monitors results for production with Checkout selected](media/search-monitors.png)

If everything passes, **Enter** opens the monitor. To open a specific report, press **⌘ K** on macOS or **Ctrl K** on Windows and choose **Check Reports**.

## Get started

1. [Install Oh Dear from the Raycast Store](https://www.raycast.com/oh-dear/ohdear). Widgets need Raycast 2.16 or later on macOS or Windows.
2. Run **Search Monitors**. Sign in to Oh Dear in your browser, pick one team, choose the monitors to share, and click **Allow access**. Both widgets use the same read-only connection. You don't need an API key.
3. Run **Manage Widgets**, search for **Oh Dear**, and add **Response Times**, **Open Issues**, or both.
4. Select **Response Times**, open the action panel with **⌘ K** or **Ctrl K**, and choose **Edit Widget Settings**. Pick at least one monitor or tag, choose a display, and select **Save Widget Settings**.

![Response Times settings with Checkout pinned, the production tag selected, and charts for the last hour](media/settings.png)

**Open Issues** starts with all the monitors you shared. To see only production outages, edit that widget's settings, leave **Monitors** empty, select your production tag under **Include Tags**, choose **Uptime** under **Checks**, and turn off **Include warnings**.

**Upgrading from Show Sites?** Run **Search Monitors** to sign in once. The extension no longer uses your API token. Add or remove monitors in Oh Dear.

## Missing a monitor?

- If you can find it in **Search Monitors**, check the widget's filters. **Response Times** needs an HTTP, TCP, or ping monitor with uptime enabled. Pinned monitors come first, then matching tags, up to 12 monitors. Use **⌘ ⇧ ↓** or **Ctrl Shift ↓** for the next page, or **Make Larger** for more room.
- If it's missing from search, open [Connected apps](https://ohdear.app/user/connected-apps) in the team you connected. Choose **Edit access** for Raycast, update the selection, and refresh the widget.
- To switch teams, sign out of Oh Dear in Raycast's extension settings and run **Search Monitors** again. Choose the new team and set up its widgets. To disconnect, revoke Raycast's access in **Connected apps**.
