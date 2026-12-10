# Fireflies.ai for Raycast

Search meetings, open **Meeting Prep** for upcoming calls in one click, send Fred to live meetings, monitor active calls in your menu bar, and query Fireflies with Raycast AI (`@fireflies`).

## Features

- **Search Meetings** — Instant cached search across Fireflies transcripts, summaries, keywords, and action items. Copy summary, action items, or full transcript in one shortcut.
- **Upcoming Meetings** — Lists ongoing and upcoming calendar meetings. Pressing Enter opens **Meeting Prep** directly in Fireflies Desktop (`fireflies://meeting-prep?meetingId=...`) when installed, or in the web app (`https://app.fireflies.ai/welcome/meeting-prep?pid=...`).
- **Send Fred to Live Meeting** — Auto-detects Zoom, Google Meet, Microsoft Teams, or Webex URLs from your clipboard and invites Fred.
- **Active Meetings (Menu Bar)** — Shows live Fireflies recordings in your macOS menu bar with one-click access to the Live window (`fireflies://live/...`).
- **Raycast AI Tools (`@fireflies`)** — `search-meetings`, `get-meeting-summary`, `get-upcoming-meetings`, and `add-to-live-meeting`.

## Local Development

Requires Node `26.15.0` (`nvm use` reads `.nvmrc`).

```bash
npm install
npm run dev
```

For staging or local testing, `npm run dev` automatically selects staging (`environment.isDevelopment` → `https://api.fireflies.dev/graphql` and `https://user-service-rest.fireflies.dev`), while Store builds target production (`https://api.fireflies.ai/graphql` and `https://user-service-rest.fireflies.ai`).

## Backend Requirements for OAuth & Upcoming Meetings

1. **OAuth 2.0 + PKCE (`user-service-go` OIDC):** Register a public PKCE client (default client ID: `fireflies-raycast`) with redirect URI `https://raycast.com/redirect?packageName=Extension` and refresh tokens enabled.
2. **Upcoming Meetings (`public-api-ff`):** Expose `upcoming_meetings` on the Public GraphQL API (returning `meeting_id`, `title`, `start_time`, `end_time`, `meeting_url`, `is_ongoing`, `fred_added`, `has_prep`, `attendees`).

## Scripts

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
