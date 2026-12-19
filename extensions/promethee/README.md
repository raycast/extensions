# Promethee

See your Promethee tasks, focus, notes, leaderboard, and guilds in Raycast.

Promethee is a focus app. This extension talks to the official Promethee MCP server at `https://mcp.promethee.io/mcp`. It signs you in with OAuth PKCE. Tokens stay in Raycast's secure OAuth storage. The extension does not read a password, a local database, cookies, or session files.

## Commands

- **My Tasks** — Open tasks grouped by project. Filter by Open, Completed, All, Today, or High Priority. Complete, reopen, create, edit, and copy a task.
- **Create Task** — Add a task with an optional project, scheduled date, deadline, and priority. Each attempt uses one `client_request_id`, so a retry does not create a duplicate.
- **Focus Status** — The session that is running, today's totals, your level, XP, streaks, and a 7-day report. Today counts ended sessions only.
- **Add Daily Note** — Append a note, or replace the day's note after you confirm.
- **Add Session Note** — Attach a note to the current session or a recent one.
- **Leaderboard** — Your rank, league, points to the next league, and standings for League, Week, or Month.
- **My Guilds** — Your guilds, weekly ranks, a weekly report, and a read-only guild search.
- **Open Promethee** — Opens Promethee so you can start a focus session. If you pass a task title, Raycast copies it first. If the app is not installed, Raycast offers [promethee.io](https://www.promethee.io).

## Preferences

- **Default Task Filter** — The filter selected when My Tasks opens.
- **Show Completed Tasks** — Include completed tasks for Open, Today, and High Priority.
- **OAuth Client ID** — Optional public client ID. Used only when dynamic registration is unavailable. This is not a secret. Do not put a client secret or a password here.

## Sign-in

The first time a command needs your account, choose **Connect Promethee**. Raycast discovers Promethee's OAuth settings from `/.well-known/oauth-protected-resource` and the authorization server metadata, registers a public client when it can, and stores the client ID locally. Access and refresh tokens are stored with `OAuth.PKCEClient`.

Raycast's web redirect URI is `https://raycast.com/redirect?packageName=Extension`. Some providers also use `https://raycast.com/redirect/extension`. If Promethee rejects that URI, the error includes the URI, the endpoint, and the response so you can allow it on the OAuth client.

Disconnect from any command, or use the logout control Raycast adds after you connect. Disconnect removes the tokens and the cached public client ID.

## History limits

Some accounts only receive history after a plan window. When Promethee sends `locked_before_window` or `window_start_ms`, the command shows: "History is limited by your Promethee plan."

## Development

Requirements: Node.js 22+, npm 10+.

```bash
cd extensions/promethee
npm install
npm test
npm run lint
npm run build
npm run dev
```

## What to verify in Raycast on a Mac

1. Import the extension and run **My Tasks**. Connect Promethee and confirm the browser returns to Raycast. If sign-in fails, read the redirect URI in the error.
2. Confirm task text, projects, dates, and priorities match the app. Complete a task and create one. Retry a failed create and confirm you do not get a duplicate.
3. Open **Focus Status** with a session running, and with none running. Confirm the 7-day report and the plan notice when history is limited.
4. Add a daily note in Append mode, then Replace mode, and confirm Replace asks before overwriting.
5. Open **My Guilds** and **Search Guilds**. Confirm there is no invite action.
