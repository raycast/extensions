# Oh Dear for Raycast

See which monitors are down and how quickly they respond when you open Raycast. Click an issue to go straight to its report in [Oh Dear](https://ohdear.app).

## Get started

1. [Install Oh Dear from the Raycast Store](https://www.raycast.com/oh-dear/ohdear). Widgets need Raycast 2.16 or later on macOS or Windows.
2. Run **Search Monitors** in Raycast. Sign in to Oh Dear in your browser, pick one team and choose which monitors to share. Click **Allow access**. Both widgets use this read-only connection. You don't need an API key.
3. Run **Manage Widgets**, search for **Oh Dear** and add **Open Issues**, **Response Times** or both.
4. Select a widget and choose **Edit Widget Settings** from its action panel. For **Response Times**, pick at least one monitor or tag and select **Save Widget Settings**. **Open Issues** already shows problems across all the monitors you shared.

**Upgrading from Show Sites?** Run **Search Monitors** to sign in once. The extension no longer uses your API token. To add or remove monitors, open Oh Dear in your browser.

## Open Issues

Outages come first, followed by other failures and warnings. The widget refreshes every minute. It hides snoozed checks by default.

To see just production outages, select **Open Issues** and choose **Edit Widget Settings** from its action panel. Add your production tag under **Include Tags**, choose **Uptime** under **Checks** and turn off **Include warnings**. Save your settings. This won't change your response time charts.

## Response Times

Select **Response Times**, press **⌘ K** on macOS or **Ctrl K** on Windows, and choose **Edit Widget Settings**. Pick HTTP, TCP or ping monitors with uptime enabled. Under **Display**, choose a layout and select **Save Widget Settings**.

**Charts** (default) shows up to four trends at once over the last hour, six hours or 24 hours.

![Example charts for four monitors](media/response-times.png)

**Compact List** shows up to nine monitors at once in three rows. Choose **Make Larger** in the action panel if you need more room.

![Example compact list with nine monitors](media/compact.png)

*Illustrations with sample data. Both layouts refresh every five minutes. Switching keeps your monitors, tags and chart time range.*

Green means the monitor is up. Orange means it's up but the latest reading exceeds your performance threshold. During an outage, **Down** replaces the last reading and the chart stays visible. Grey means Oh Dear is waiting for a result or couldn't determine the monitor's status.

## Find a monitor or report

Run **Search Monitors** and type a name, address or tag. Press **Enter** to open the most urgent issue, or the monitor if there are no issues. Open the action panel with **⌘ K** on macOS or **Ctrl K** on Windows and choose **Check Reports** to open a different report.

## Missing a monitor?

- If it appears in **Search Monitors**, check the widget's filters. Pinned monitors come first in **Response Times**. Monitors matching any selected tag fill the remaining slots, up to 12 monitors. Use **⌘ ⇧ ↓** on macOS or **Ctrl Shift ↓** on Windows to see the next page.
- If it's missing from **Search Monitors**, check [Connected apps](https://ohdear.app/user/connected-apps) in the team you connected. Choose **Edit access** for Raycast, update the selection and refresh the widget.
- To switch teams, sign out of Oh Dear in Raycast's extension settings and run **Search Monitors** again. Choose the new team and set up its widgets. To stop sharing data, revoke Raycast's access in **Connected apps**.
