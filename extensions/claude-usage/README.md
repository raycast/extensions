# Claude Usage for Raycast

Shows your Claude plan usage limits as [Raycast widgets](https://developers.raycast.com/widgets/getting-started) in Root Search.

| Widget | Template | Shows |
| --- | --- | --- |
| **Claude Usage** | `Widget.Gauges` (rings) | 5-hour and 7-day limits, plus any model-specific 7-day limits your plan has, with time until reset. With only one limit the card shows a big number with its ring beside it. Rings are neutral grey, going orange at 75% and red at 90%. |
| **Claude Weekly Breakdown** | `Widget.Stats` | How much of your weekly limit went to Claude Code, chats and Cowork. |

## How it gets your usage

It reuses Claude Code's sign-in. The extension reads the OAuth token Claude Code stores in the macOS keychain (`Claude Code-credentials`, falling back to `~/.claude/.credentials.json`) and calls the same endpoint Claude Code's `/usage` uses (`GET https://api.anthropic.com/api/oauth/usage`). It's undocumented, so it may change.

To keep API calls down, it first reads the copy of that response Claude Code saves in `~/.claude.json`. If that copy is under 5 minutes old it's used as is. If the API is rate-limiting or unreachable, a saved copy up to a day old is shown, faded, with its time in the tooltip.

Limits are labelled from the response: `session` is **5-Hour**, `weekly_all` is **7-Day**, and a `weekly_scoped` row (a limit on one model or surface) uses the label the server sends, such as **7-Day Fable**. No model names are hardcoded, so new models show up without an update.

The token is only read, never refreshed. Refreshing it here would rotate the refresh token and sign Claude Code out. If the token has expired, the card says so; run `claude` once and it refreshes on its own.

The first time it runs, macOS may ask whether Raycast can read the `Claude Code-credentials` keychain item. Choose **Always Allow**.

## Refreshing

- When you open Root Search, the cards fetch fresh numbers straight away, showing the last ones until they arrive.
- While Root Search stays open, they poll every 60 seconds.
- While Raycast is hidden, they refresh only every 30 minutes (the manifest `interval`).
- If a refresh fails, the last numbers stay on the card, faded, with the time of the last update in the tooltip.

## Develop

```bash
npm install   # npm only: the Store requires package-lock.json
npm run dev
```

Then open Raycast, run **Manage Widgets**, and add **Claude Usage** and **Claude Weekly Breakdown**. Resize a card with ⌘ + and ⌘ −.

## Use it without the dev server

```bash
npm run install-local
```

This builds a production copy into `~/.config/raycast/extensions/claude-usage`, where Raycast loads it from. It stays installed after you stop `npm run dev`; rerun the command after pulling changes.
