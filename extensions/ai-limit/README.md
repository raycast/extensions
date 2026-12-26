# AI Subscription Limits

See how much of your AI subscriptions you have left, right in Raycast: Root Search widgets with gauges and a full dashboard with reset timers. Works on **Windows** and **macOS**.

## Features

- **AI Limits Gauges** (widget) — ring dials with the remaining (or used) quota of each subscription.
- **AI Limits Overview** (widget) — compact list with exact percentages, secondary windows, reset countdowns and OpenRouter credit balance.
- **AI Subscription Limits** (command) — detailed view with progress bars, exact reset times, data source, manual limits and one-click actions.
- **Multiple accounts** per provider, with a choice of which account the widgets show.

## Setup

1. Open Raycast, run **Manage Widgets** and add **AI Limits Gauges** and/or **AI Limits Overview**.
2. Sign in to the tools you use, or add a token in the extension preferences (see the table below).
3. Open **AI Subscription Limits** to see details, force-refresh (`Cmd+R` / `Ctrl+R`) or set a manual limit.

## Supported providers

| Provider                   | Read automatically from                                        | Optional preference                                 |
| -------------------------- | -------------------------------------------------------------- | --------------------------------------------------- |
| **Claude / Claude Code**   | `~/.claude/.credentials.json` (written by Claude Code)         | `Claude OAuth Token`                                |
| **OpenAI Codex / ChatGPT** | `~/.codex/auth.json` (or `$CODEX_HOME/auth.json`)              | `Codex / ChatGPT Access Token` + `Codex Account ID` |
| **Cursor**                 | The signed-in Cursor desktop app                               | `Cursor Token / Session Cookie`                     |
| **GitHub Copilot**         | GitHub CLI (`gh auth token`) or the local Copilot sign-in      | `GitHub Token (Copilot)`                            |
| **Antigravity / Gemini**   | The official `agy` CLI (`agy -p /usage`), when it is installed | — (use a manual limit)                              |
| **OpenRouter**             | The `OPENROUTER_API_KEY` environment variable                  | `OpenRouter API Key`                                |

Every provider can be switched off in the preferences. Credentials are only used to query the provider's own usage endpoint; they never leave your machine except in those requests.

> **Manual limits:** every provider (and account) supports a manual limit (`Cmd+E` / `Ctrl+E` in the dashboard). Use it for plans without a public quota endpoint or for custom limits. While set, it replaces automatic polling.

## Multiple accounts

In the dashboard press `Cmd+N` / `Ctrl+N` on any row (**Add &lt;Provider&gt; Account**). Give the account a name and either paste its token or tick **Import the account that is signed in on this machine right now** (sign in as account A, add it, switch to account B, add it).

- Every enabled account gets its own row and its own gauge. Manual limits are per account.
- **Show Only This Account in Widgets** picks one account per provider for the widgets; **Show All … Accounts in Widgets** reverts. The dashboard always lists every account.
- **Edit**, **Disable** / **Enable** and **Remove Account** manage accounts. Disabled accounts are listed under _Disabled Accounts_ and are not polled.
- Antigravity / Gemini has no per-account API, so extra accounts there are tracked with manual limits.
- Tokens are stored only in Raycast's local storage. OAuth tokens (Claude, Codex) can expire; import the account again after signing in again.

## Caching and rate limits

- Readings are cached locally (default 5 minutes, configurable in the preferences) and widgets refresh every 5 minutes.
- On HTTP `429` the extension backs off per provider (respecting `Retry-After`) and keeps showing the last good reading, marked as **stale**.
- Changing a token or account id clears that account's cached reading.
