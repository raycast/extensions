# Metrix.Bar for Raycast

Control your [Metrix.Bar](https://metrix.bar/) dashboards directly from [Raycast](https://www.raycast.com/) on macOS. Find and open dashboards in any window mode, refresh or organize them without leaving the keyboard, discover new dashboards from registries, check Plus Inboxes, or ask `@metrix-bar` in Raycast AI.

## Screenshots

|              Search Dashboards               |              Dashboard Actions               |
| :------------------------------------------: | :------------------------------------------: |
| ![Search Dashboards](media/metrix-bar-1.png) | ![Dashboard Actions](media/metrix-bar-2.png) |

|              Dashboard Details               |              Browse Registries               |
| :------------------------------------------: | :------------------------------------------: |
| ![Dashboard Details](media/metrix-bar-3.png) | ![Browse Registries](media/metrix-bar-4.png) |

|              Plus Inbox Messages               |
| :--------------------------------------------: |
| ![Plus Inbox Messages](media/metrix-bar-5.png) |

## What You Can Do

- **Search Dashboards**: Find installed dashboards by display name, author title, custom group, category, or ID. Open panels in place, in a window, full screen, or as a standalone Plus app; refresh, enable or disable, pin, rename, move across groups, inspect live status and documentation, copy panel links, or create Quicklinks.
- **Refresh All Dashboards**: Refresh every enabled dashboard in the background with quick HUD feedback and without switching focus to Metrix.Bar.
- **Browse Registries**: Explore Official, Awesome, and custom registries configured in Metrix.Bar, filter by registry, check install or update status, refresh catalogs, and start confirmed installations.
- **Search Inboxes** _(Metrix.Bar Plus)_: Copy Plus Inbox email addresses or webhook URLs, pause or resume incoming deliveries, and read recent email or webhook messages and attachment details.
- **Ask Raycast AI (`@metrix-bar`)**: Check which dashboards are disabled or have updates, open/close/toggle/refresh/enable/disable dashboards (with confirmation before enabling or disabling), and review recent Plus Inbox messages without exposing secrets.

## Requirements & Installation

Install and launch [Raycast](https://www.raycast.com/) and [Metrix.Bar](https://metrix.bar/) (v0.4.6 or newer) on your Mac, then [install Metrix.Bar from the Raycast Store](https://www.raycast.com/miantiao/metrix-bar).

## Connect to Metrix.Bar

Configure the connection once before first use:

1. Open Metrix.Bar and go to **Settings → Agent**.
2. Turn on **Local API**, then copy your **Local API URL** and **API Token**.
3. Run any Metrix.Bar command in Raycast and open extension preferences when prompted.
4. Paste your **Local API URL** and **API Token**.

Notes:

- **Local API URL**: Enter the exact local HTTP address shown on your Agent settings page (`http://127.0.0.1:<port>`, `http://localhost:<port>`, or `http://[::1]:<port>`). Do not add a path, query string, username, or password.
- **API Token**: Stored in Raycast's password preference field and used only to authenticate requests to Metrix.Bar on your Mac.

## Search & Control Dashboards

Open **Search Dashboards** to view dashboards grouped into Pinned items and your custom sidebar groups. Press `⌘P` to filter by **All Dashboards**, **Enabled**, **Disabled**, **Updates Available**, or any sidebar group.

Press `Enter` to act on the selected dashboard:

| Dashboard State              | Press Enter             | Key Actions (`⌘K`)                                                                                                                                                                                                                                                                             |
| :--------------------------- | :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enabled                      | Open panel              | Open Dashboard Settings, Panel Actions (`Open in Window`, `Toggle Panel`, `Close Panel`, `Open in Full Screen`, `Launch Standalone App` on Plus), Refresh Dashboard, Show Details, Add to Raycast Search, Copy Panel Link, Pin/Unpin, Manage Dashboard (`Rename…`, `Move to Group`, `Disable`) |
| Disabled (tagged `Disabled`) | Open dashboard settings | Show Details, Enable Dashboard, Pin/Unpin, Manage Dashboard (`Rename…`, `Move to Group`)                                                                                                                                                                                                       |

### Keyboard Shortcuts

- `⌘R`: Reload the current list.
- `⌘⇧R`: Refresh the selected enabled dashboard (or refresh the selected registry in **Browse Registries**).
- `⌘D`: Show or hide the live details pane (status, errors, version, group, last update time, and documentation).
- `⌘⇧K`: Create a Quicklink (**Add to Raycast Search**) for the selected enabled dashboard.
- `⌘⇧C`: Copy the selected dashboard's panel link, registry install link, or inbox webhook URL.
- `⌘.`: Pin or unpin the selected dashboard in Metrix.Bar's sidebar.
- `⌘E`: Rename the selected dashboard instance locally.
- `⌘⇧P`: Pause or resume delivery in **Search Inboxes**.

Common actions (`⌘K`) remain available even when the list is empty or Metrix.Bar is offline: **Refresh List**, **Open Metrix.Bar**, **Open Metrix.Bar Settings** (Agent, Registries, Account, General), and **Extension Preferences**. When at least one enabled dashboard is loaded, **Refresh All Dashboards** is also available.

## Open Dashboards Directly from Raycast Search

Create a Quicklink to launch any enabled dashboard straight from Raycast's root search:

1. Select an enabled dashboard in **Search Dashboards**.
2. Press `⌘⇧K` or choose **Add to Raycast Search** (`⌘K`).
3. Confirm the display name and press `⌘↵` to save.

Saved Quicklinks open Metrix.Bar directly without querying the list first, and you can assign an alias or hotkey in Raycast preferences.

## Browse Registries & Inspect Plus Inboxes

- **Browse Registries**: Filter across Official, Awesome, and custom registries (`⌘P`), press `Enter` to launch Metrix.Bar's install confirmation sheet, open already-installed instances directly, copy install links (`⌘⇧C`), or refresh a registry catalog (`⌘⇧R`).
- **Search Inboxes**: Browse Plus Inboxes, press `Enter` to inspect recent email and webhook messages with live preview and full-screen view, copy email addresses or webhook URLs (`⌘⇧C`), or pause and resume incoming deliveries (`⌘⇧P`).

## Troubleshooting

| Message                                                        | Common Cause                                                                            | What to Do                                                                                            |
| :------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| **Could Not Connect to Metrix.Bar** / **Connection Timed Out** | Metrix.Bar is not running, Local API is turned off, or the local port changed.          | Launch Metrix.Bar, enable Local API in **Settings → Agent**, check **Local API URL**, and press `⌘R`. |
| **Check Connection Preferences**                               | Local API URL or API Token format is invalid.                                           | Open extension preferences and paste the exact local HTTP URL and token shown in Agent settings.      |
| **Authentication Failed**                                      | API Token does not match or was regenerated.                                            | Copy the current token from Metrix.Bar **Settings → Agent** and update **API Token** in preferences.  |
| **Metrix.Bar Plus Required**                                   | Action requires Plus (for example, Plus Inboxes or exceeding the Free dashboard limit). | Choose **Open Account Settings** to review or activate Metrix.Bar Plus.                               |
| **Action Unavailable**                                         | Dashboard has no interactive panel, is disabled, or Standalone App mode is turned off.  | Enable the dashboard or its standalone app mode in Metrix.Bar dashboard settings.                     |
| **No Dashboards Installed**                                    | No dashboards are installed yet.                                                        | Use **Browse Registries** or open Metrix.Bar to install a dashboard, then press `⌘R`.                 |

### Privacy & Network Access

Quicklinks, copied panel/install links, AI tool outputs, and error messages never expose your API token or inbox webhook secrets. **Copy Webhook URL** copies the inbox's full secret-bearing webhook URL to your clipboard as concealed text (keeping it out of Clipboard History); treat copied webhook URLs as secrets and do not share them publicly. All dashboard, registry, and inbox requests stay on your Mac via Metrix.Bar's local API; dashboard icons are fetched from Iconify or the dashboard's icon URL when needed.

## License

[MIT License](https://github.com/agili-app/metrix-bar-raycast/blob/main/LICENSE)

Copyright 2026 Agili
