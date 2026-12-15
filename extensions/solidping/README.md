# SolidPing for Raycast

[SolidPing](https://solidping.io) is an open-source uptime monitoring service. This extension brings your checks and incidents to [Raycast](https://raycast.com).

Self-hosting SolidPing is free and open source (AGPL-3.0). The hosted service at [solidping.io](https://solidping.io) has a free plan with limits and paid plans: see the [pricing page](https://www.solidping.io/pricing).

## Commands

| Command              | What it does                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Search Checks**    | Lists every check with its status (up, down, degraded, paused...). Filter by status, open a check in SolidPing, copy its URL or target, and see its 20 most recent results.                                                                                                                                                                         |
| **Active Incidents** | Lists the open incidents. Acknowledge (`⌘↵`), resolve (`⌘⇧R`) or open them in SolidPing. Switch to recently resolved incidents with the dropdown.                                                                                                                                                                                                   |
| **Menu Bar Status**  | A menu bar indicator refreshed every minute (30 seconds to 15 minutes, set in its preferences): based on the checks (green when all checks are up, orange when a check fails without an open incident, red with the number of open incidents) or on the incidents alone (see its preferences). The menu lists the incidents and the failing checks. |
| **Create Check**     | Creates an HTTP(S), TCP port, ping, DNS, SSL certificate or domain expiry check.                                                                                                                                                                                                                                                                    |

## Install

Install it from the [Raycast Store](https://www.raycast.com/fclairamb/solidping).

### Find a check from the root search

Add Search Checks to your fallback commands: type anything in the root search, press `⌘K` on one of the commands listed under "Use … with" and choose **Manage Fallback Commands**. Then type a check name in the root search and pick **Search Checks** at the bottom of the results.

## Setup

1. Sign in to SolidPing (https://solidping.io, or your own server).
2. Open **Account > API Tokens** (`/d/orgs/<your-org>/account/tokens`) and click **Create Token**.
3. Copy the token (it starts with `pat_` and is shown only once).
4. Run any SolidPing command in Raycast and paste the token when asked.

### Preferences

| Preference    | Description                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| API Token     | The personal access token created above. Required.                                                   |
| SolidPing URL | Defaults to `https://solidping.io`. Set it to the URL of your server if you host SolidPing yourself. |
| Organization  | Organization slug. Leave it empty to use the organization the token was created in.                  |

Menu Bar Status has two preferences of its own:

- **Status Based On**: _Checks_ (the default) colors the icon from the checks, as above. _Incidents_ looks at the open incidents only: green without open incident, orange when every open incident is acknowledged, red when one is not, with the number of open incidents. The menu then leaves the failing checks out, and the check list is not fetched.
- **Refresh Every**: 30 seconds, 1, 5 or 15 minutes (1 minute by default). Opening the menu always refreshes it.

The token acts with your permissions: acknowledging or resolving an incident and creating a check need a role that allows it in the organization.

## License

MIT
