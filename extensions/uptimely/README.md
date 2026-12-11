# Uptimely for Raycast

Check your [Uptimely](https://getuptimely.com) monitors without leaving the keyboard.

You need an Uptimely account and a project API key. Reading works on the Free plan; adding monitors and muting alerts need Pro.

## Commands

| Command              | What it does                                                                                                                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Search Monitors**  | Every monitor with its current status and 30-day uptime, grouped into Down, Degraded and Operational. Filter by status, open the details (recent status changes and the incidents that touched the monitor), open it in Uptimely, copy its URL, and mute or unmute its alerts. |
| **Recent Incidents** | Your project's incidents, newest first, with state, severity and the monitors they affected. Filter to unresolved ones.                                                                                                                                                        |
| **Monitor Status**   | A menu bar item that shows how many monitors are down and lists them. It refreshes every hour in the background.                                                                                                                                                               |
| **Add Monitor**      | A form to add a Website, API, External Status Page, Ping, IP, Port, DNS, SSL Certificate or Domain monitor.                                                                                                                                                                    |

### AI tools

Mention `@uptimely` in Raycast AI to ask things like:

- "@uptimely is the docs site down?"
- "@uptimely what is down right now?"
- "@uptimely any open incidents?"

The AI tools only read data.

## Setup

1. Sign in to [Uptimely](https://app.getuptimely.com) and open the project you want to see in Raycast.
2. Go to **Settings → API Keys** and create a key. It starts with `uptimely_live_`.
   - For the read commands and AI tools, the key needs the `monitors:read` and `incidents:read` scopes.
   - To mute alerts or add monitors, it also needs `monitors:write`. API writes are part of the Pro plan; the Free plan can read.
3. Run any Uptimely command in Raycast and paste the key when asked.
4. Optional: set **Project Slug** to the part after `/dashboard/` in your Uptimely address bar (for example `my-project` in `app.getuptimely.com/dashboard/my-project/home`). With it, "Open in Uptimely" goes straight to the monitor or incident.

An API key belongs to one project. To switch projects, paste a key from the other project.

## API usage

Every command uses Uptimely's public REST API, and each request counts toward your project's monthly API allowance (1,000 requests a month on Free, 100,000 on Pro).

- Search Monitors makes 2 requests, plus 1 per monitor for the 30-day uptime. Turn off **Show 30-day uptime in Search Monitors** in the extension preferences to skip those.
- The menu bar makes 1 request per hourly refresh, about 720 a month, and reuses its last result when you open it within 5 minutes. If the monthly allowance runs out, it stops calling until the allowance resets.

## "Mute alerts" versus pausing

Uptimely's API mutes a monitor's alerts: checks keep running and status pages stay accurate, but no incident or alert pages anyone until the mute ends. Switching probing off entirely is done in the Uptimely dashboard, and monitors with probing switched off show a pause icon in the list.

## Privacy

The extension talks only to `app.getuptimely.com` with your API key. It stores nothing outside Raycast's own preferences and cache.
