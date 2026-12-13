# SolidPing for Raycast

[SolidPing](https://solidping.io) is an open-source uptime monitoring service. This extension brings your checks and incidents to [Raycast](https://raycast.com).

## Commands

| Command              | What it does                                                                                                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Search Checks**    | Lists every check with its status (up, down, degraded, paused...). Filter by status, open a check in SolidPing, copy its URL or target, and see its 20 most recent results.                                                |
| **Active Incidents** | Lists the open incidents. Acknowledge (`⌘K`), resolve (`⌘⇧R`) or open them in SolidPing. Switch to recently resolved incidents with the dropdown.                                                                          |
| **Menu Bar Status**  | A menu bar indicator refreshed every minute: green when all checks are up, orange when a check fails without an open incident, red with the number of open incidents. The menu lists the incidents and the failing checks. |
| **Create Check**     | Creates an HTTP(S), TCP port, ping, DNS, SSL certificate or domain expiry check.                                                                                                                                           |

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

The token acts with your permissions: acknowledging or resolving an incident and creating a check need a role that allows it in the organization.

## Development

```bash
npm install
npm run dev     # load the extension in Raycast
npm run lint
npm run build
```

`npm run test:api` exercises every API call of the extension against a real server:

```bash
SOLIDPING_URL=http://localhost:4000 SOLIDPING_TOKEN=pat_... npm run test:api
# SOLIDPING_WRITE=1 also creates checks and acknowledges/resolves an incident: test servers only
```

## License

MIT
