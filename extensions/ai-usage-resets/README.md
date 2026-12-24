# AI Usage & Resets

Check Claude and ChatGPT usage windows, the time until each automatic refresh, and the expiry of any one-time full reset. The widget uses your signed-in command-line tools for read-only checks. It cannot redeem a reset.

## Get started

1. Sign in to Claude Code, Codex CLI, or both on macOS. For Claude Code, follow the [folder setup](#claude-code-setup) below first.
2. In Raycast, open **Extensions → AI Usage & Resets** and turn off any providers you do not use. If Claude gave you a full reset, enter its optional expiry with a UTC offset.
3. Run **View Reset Times** to confirm which windows your tools report.

## Widget controls

Open **Manage Widgets** in Raycast and add **Usage & Resets**. Give it the full row to show up to three columns without paging. Narrower cards may paginate.

| Action | Result |
| --- | --- |
| Click the widget | Switch between time left and end dates |
| Right-click → Configure Subscriptions and Time | Select providers, individual limits, full resets, timezone and time format |
| Right-click → Refresh Usage | Ask the enabled providers for a fresh reading |
| View Reset Times | See the source status, last check times and individual readings |

**Days and hours** is the default for multi-day limits. **Total hours** is available in settings. Active full reset timers include seconds. A clock in place of a meter marks a previously saved reading.

Turn off an entire provider if you do not use it. This stops its usage checks. Individual visibility switches filter the provider's combined report. The configured CLI account determines which limits appear.

### Automatic limits

- Claude Code can report the current 5-hour window, overall weekly usage and Fable weekly usage. Weekly percentages share a countdown only when the timestamps match.
- Codex can report a 5-hour window, a weekly window or both. Windows are identified by duration in either response slot. An account's plan name alone never enables a limit.
- Percentages show the portion used. A reported 0% is valid. Missing data and windows that have already ended are never treated as zero usage.

### One-time full resets

| Provider status | Widget behavior |
| --- | --- |
| Codex reports zero available | Hide its full reset. The detail view says **None left**. |
| One or more available | Show the earliest reported future expiry, or the count if no expiry was supplied. |
| Report unavailable or stale | Hide unverified credits. The detail view says **Unknown**. |
| Claude full reset | Optional saved deadline. Clear the field or turn it off after use. Claude Code's usage screen does not confirm redemption. |
| No active full resets | Drop the full-reset section. A saved deadline that just passed can display **Expired** for one hour. |

Optional expiry fields accept ISO 8601 with an offset, for example `2032-05-03T09:00:00+08:00`. A saved Codex time can supply a missing timestamp for a confirmed credit or round the same credit down by less than a minute. It cannot override a zero count.

## Claude Code setup

Claude's built-in `/usage` screen requires a trusted working folder. For isolation the reader runs only from the dedicated empty directory shown below. If you use Claude, create and inspect that folder first. Do not use a project folder or store files there.

```sh
dir="$HOME/Library/Application Support/Reset Countdown/Claude Usage"
mkdir -p -m 700 "$dir"
cd "$dir"
ls -A
```

If it is empty, run `claude --safe-mode --ax-screen-reader --tools ""` there. Review Claude's folder prompt yourself, run `/usage`, then exit. The extension never accepts a trust or login prompt. It requires macOS Expect and a Claude Code version supporting these flags and the English terminal usage screen. Output changes can interrupt readings.

## Data and permissions

While the widget or detail view is active, usage is normally checked every three minutes, with earlier retries after failures or rollovers. Countdown ticks use the local clock. The signed-in tools can contact their providers. The extension opens no remote listener and does not read the keychain or store access tokens.

- Codex uses the app server over standard input and output. The only account request is `account/rateLimits/read`. Account IDs, credit identifiers, balances and raw responses are discarded.
- Claude Code runs with customizations disabled. The Expect helper sends only `/usage` after observing the safe-mode banner. It filters the screen to quota labels, percentages and dates. The parser pins the child process to Asia/Shanghai and converts timestamps to the selected display zone.
- Raycast local storage holds the latest reduced readings and view mode. Preferences contain visibility settings and any manually supplied deadlines. A failed refresh retains previous meter values only until their recorded window ends. Use **Refresh Usage** after switching accounts.
- If an optional local application named `Reset Countdown.app` exists on the Desktop, an action can open it. The app is independent and is not part of this repository.

## Development

Requirements are Raycast for macOS with widget support, Node.js 22.22.2 or newer, npm, and the signed-in command-line tools for the providers you want to use. The build targets Raycast API 2.18.1. The CLI lookup checks the user's local bin directory, Homebrew, and /usr/local/bin. Codex can also use the application bundle.

1. From the `extensions/ai-usage-resets` folder in the Raycast extensions repository, run `npm ci`.
2. Run `npm run dev` to register the development extension with Raycast.
3. Configure subscriptions and add the widget in **Manage Widgets**. No expiry date is bundled.
4. Run `npm test` for the offline test suite, `npm run lint` for validation, and `npm run build` for the distribution build. The build includes TypeScript checking.

## Tests

The test responses are synthetic. They cover duration-based Plus/Pro selection, missing and multiple credits, disabled subscriptions, delayed readings, independent Fable windows, single-provider layouts, expiry boundaries and time zones. No test signs into a provider or spends a reset.

Provider names and symbols belong to their respective owners. This project is independent of Raycast, Anthropic and OpenAI.
