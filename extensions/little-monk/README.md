# Little Monk

View today's plan, live deep work timer, daily stones, and saved quotes directly in Raycast Root Search, and quickly add tasks or save captures to Little Monk.

## Requirements

- A **Little Monk account** with **Little Monk Pro** (cloud sync, web access, and connected tools require Pro).
- Sign in directly from any Little Monk command or widget using your Little Monk account — no API keys to copy.

## Included Widgets

- **Today**: Scheduled tasks, deep work sessions, and captured tasks (configurable scope), with one-click open and explicit Mark Task Done.
- **Deep Work**: Live countdown for your running deep work session (or your next planned block when idle). Timer expiry never marks a task complete on its own.
- **Daily Stones**: Today's stones, recorded focus minutes, completed tasks, and ended sessions.
- **Saved Quote**: Calm four-hour rotation of your own saved quotes and highlights.

## Included Commands & AI

- **Today**: Search today's schedule and captured tasks, mark tasks done, or open items in Little Monk.
- **Add Task**: Create a scheduled quick task (supports natural times like `today 3pm for 30 min`) or a captured task.
- **Quick Capture**: Save a Note, Quote, Highlight, Link, or Idea to Captures.
- **Raycast AI (MCP)**: Connects to `https://app.littlemonk.app/mcp` so you can reference `@little-monk` in Raycast AI Chat.

## Opening Items

On macOS, items open directly in the Little Monk desktop app (`littlemonk://`) when installed, and fall back to the web app (`https://app.littlemonk.app`) on Windows or when the Mac app is not installed. You can force web links in Extension Preferences.

## Disconnecting

Sign out in Raycast Extension Settings, or revoke access at any time from [app.littlemonk.app](https://app.littlemonk.app) → **Account** → **Connected assistants**.

## Maintainer Setup (Before Publishing to Raycast Store)

1. Register a public PKCE OAuth 2.1 client in Supabase Auth (`Authentication → OAuth Apps`) with:
   - Redirect URI: `https://raycast.com/redirect?packageName=Extension`
   - Token endpoint auth method: `none` (public PKCE client)
2. Set `OAUTH_CLIENT_ID` in `src/lib/config.ts` (or set `LITTLE_MONK_OAUTH_CLIENT_ID` for local `npm run dev`).
3. Set `author` in `package.json` to your Raycast Store handle and add 3–6 screenshots in `metadata/`.
4. Run `npm run lint && npm run build`, then `npm run publish`.
