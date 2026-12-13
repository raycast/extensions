# Oh Dear for Raycast

See which sites are down and how quickly they respond when you open Raycast. Click an issue to go straight to its report in [Oh Dear](https://ohdear.app).

![Raycast showing a store outage and three broken links in Open Issues, with Response Times waiting for a site selection](media/widgets.png)

## Get started

1. [Install Oh Dear from the Raycast Store](https://www.raycast.com/oh-dear/ohdear). Widgets need Raycast 2.16 or later on macOS or Windows.
2. Run **Search Monitors** in Raycast. Sign in to Oh Dear in your browser, pick one team and choose which sites to share. Click **Allow access**. Both widgets use this read-only connection. You don't need an API key.
3. Run **Manage Widgets**, search for **Oh Dear** and add **Open Issues**, **Response Times** or both.
4. Run **Choose Sites for Widgets**. For **Response Times**, pick at least one site or tag and select **Save Widget Settings**. **Open Issues** already shows problems across all the sites you shared.

**Upgrading from Show Sites?** Run **Search Monitors** to sign in once. The extension no longer uses your API token. To add or remove monitors, open Oh Dear in your browser.

## Open Issues

Outages come first, followed by other failures and warnings. The widget refreshes every minute. It hides snoozed checks by default.

To see just production outages, run **Choose Sites for Widgets**, select **Open Issues**, add your production tag under **Include Tags**, choose **Uptime** under **Checks** and turn off **Include warnings**. Save your settings. This won't change your response time charts.

## Response Times

Choose HTTP, TCP or ping monitors with uptime enabled. The charts refresh every five minutes and cover the last hour, six hours or 24 hours. Click a chart to open the uptime report.

![Illustration of response time charts for a healthy site, a slow site, an outage and a pending check](media/response-times.png)

*Illustration with sample response times.*

Green means the site is up. Orange means it's up but the latest reading exceeds your performance threshold. During an outage, **Down** replaces the last reading and the chart stays visible. Grey means Oh Dear is waiting for a result or couldn't determine the site's status.

## Find a site or report

Run **Search Monitors** and type a name, address or tag. Press **Enter** to open the most urgent issue, or the monitor if there are no issues. Open the action panel with **⌘ K** on macOS or **Ctrl K** on Windows and choose **Check Reports** to open a different report.

## Missing a site?

- If it appears in **Search Monitors**, check the widget's filters. Pinned sites come first in **Response Times**. Sites matching any selected tag fill the remaining slots, up to 12 charts. A narrow widget may show fewer. Try **Make Larger** in its action panel.
- If it's missing from **Search Monitors**, check [Connected apps](https://ohdear.app/user/connected-apps) in the team you connected. Choose **Edit access** for Raycast, update the selection and refresh the widget.
- To switch teams, sign out of Oh Dear in Raycast's extension settings and run **Search Monitors** again. Choose the new team and set up its widgets. To stop sharing data, revoke Raycast's access in **Connected apps**.
