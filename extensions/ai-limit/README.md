# AI Subscription Limits (Raycast Extension + Widgets)

Track usage limits, rolling windows, reset timers, and credit balances across your AI subscriptions directly in Raycast Root Search Widgets and a full Dashboard command.

Works on **Windows** and **macOS**.

## Included Views

- **AI Limits Gauges** (`Widget.Gauges`) — Glanceable ring dials showing remaining or used quota for each subscription (primary windows first so narrow cards show every provider).
- **AI Limits Overview** (`Widget.List`) — Compact row list with exact percentages, secondary windows / reset countdowns, and OpenRouter credit balance.
- **AI Subscription Limits** (Dashboard command) — Detailed view with progress bars, exact reset timestamps, data sources, manual quota overrides, and one-click actions.

## Supported Providers

| Provider | Automatic Source | Optional Preference Override |
| --- | --- | --- |
| **Claude / Claude Code** | `~/.claude/.credentials.json` (Windows/Linux) or macOS Keychain (`Claude Code-credentials`) | `Claude OAuth Token` |
| **OpenAI Codex / ChatGPT** | `~/.codex/auth.json` (or `$CODEX_HOME/auth.json`) | `Codex / ChatGPT Access Token` + `Codex Account ID` |
| **Cursor** | Local `Cursor/User/globalStorage/state.vscdb` (`cursorAuth/accessToken`) | `Cursor Token / Session Cookie` |
| **GitHub Copilot** | Local `github-copilot/{apps,hosts}.json` or `gh auth token` | `GitHub Token (Copilot)` |
| **Antigravity / Gemini** | Official `agy -p /usage` CLI (when installed) | Manual Limit entry in Dashboard (`Cmd+E` / `Ctrl+E`) |
| **OpenRouter** | `OPENROUTER_API_KEY` env var | `OpenRouter API Key` |

> **Note:** All providers support **Manual Limit Overrides** in the Dashboard (`Cmd+E` / `Ctrl+E`), which is useful for plans without a public quota endpoint or custom enterprise limits.

## Development & Install

```bash
npm install
npm run dev
```

1. Open Raycast and run **Manage Widgets**.
2. Add **AI Limits Gauges** and/or **AI Limits Overview** to your Root Search widget row.
3. Open **AI Subscription Limits** to inspect details, force-refresh, or configure manual limits.

## Checks

```bash
npm run build
npm run lint
```

## Caching & Rate-Limit Protection

- Responses are cached in Raycast `LocalStorage` (default TTL: 5 minutes, configurable in Preferences).
- HTTP `429` responses trigger automatic per-provider backoff (respecting `Retry-After` when provided) and keep showing the last valid reading marked as **stale**.
- Widgets refresh in the background every `5m` via Raycast's native widget `interval`.

## Multiple accounts

In the **AI Subscription Limits** dashboard press `Cmd+N` / `Ctrl+N` on any row (**Add <Provider> Account**) to add another account: give it a name and either paste its token or tick **Import the account that is signed in on this machine right now** (sign in as account A, add it, switch to account B, add it).

- Every enabled account gets its own row (and its own gauge in widgets); manual limits are per account.
- **Show Only This Account in Widgets** picks one account per provider for the widgets (**Show All ... Accounts in Widgets** reverts); the dashboard always lists all accounts.
- **Disable / Enable / Edit / Remove Account** manage accounts. Disabled accounts are listed under *Disabled Accounts* and are not polled.
- Antigravity / Gemini has no per-account API, so extra accounts there are tracked with manual limits.
- Tokens are stored only in Raycast's local storage. OAuth tokens (Claude, Codex) may expire; re-import after signing in again.
