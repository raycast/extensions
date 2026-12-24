# AI Usage & Resets

Check how much of your Claude and ChatGPT/Codex limits you have used, when each window refreshes, and when any one-time full reset expires. Usage checks are read-only. This extension cannot redeem a reset.

## Get started

1. Sign in to Claude Code, Codex CLI, or both on macOS. Claude Code users should complete [the folder setup](#claude-code-setup) first.
2. In **Raycast Settings → Extensions → AI Usage & Resets**, turn off any providers you do not use. You can hide individual limits such as Fable Weekly. Turning a provider off stops checks for that provider.
3. Run **View Reset Times** to see individual readings and when each provider was last checked.
4. Open **Manage Widgets** and add **Usage & Resets** to Root Search. Give it the full row to see all three columns together. Narrower cards may paginate.

## Reading your limits

Click the widget to switch between time remaining and end dates. Choose **Days and Hours** or **Total Hours** in settings. Times use the Mac's time zone by default, with a GMT+8 option.

- Claude Code can report the current 5-hour window, overall weekly usage and Fable weekly usage. If both weekly windows end together they share a time, with separate percentages.
- Codex can report a 5-hour window, a weekly window or both. The signed-in account determines which windows appear.
- Percentages show the portion used. A zero reading is different from a missing reading. A clock in place of a progress ring marks a previous reading, which is hidden when its window ends.

The widget shows approximate remaining time in minutes or larger units. Open **View Reset Times** for full reset countdowns with seconds. Right-click the widget to refresh usage, view all times or change settings.

## One-time full resets

| Account status | What appears |
| --- | --- |
| Codex reports zero available | No Codex expiry in the widget. The detail view says **None left**. |
| One or more Codex resets available | The earliest available expiry, or the count if no expiry is supplied. |
| Codex availability unknown or stale | No unverified countdown. The detail view says **Unknown**. |
| Claude full reset | An optional deadline you enter yourself. Clear it or disable it after use. Claude Code does not confirm redemption. |
| No active full resets | The full-reset section disappears. A deadline that just passed can display **Expired** for one hour. |

Enter deadlines as ISO 8601 with an offset, for example `2032-05-03T09:00:00+08:00`. A saved Codex time can supply a missing timestamp for a confirmed credit or round the same credit down by less than a minute. It never overrides a zero count.

## Claude Code setup

Claude Code requires a trusted folder for its interactive usage screen. The extension uses only the dedicated empty directory below. Do not put project files in it. Create and inspect the directory before trusting it.

```sh
dir="$HOME/Library/Application Support/Reset Countdown/Claude Usage"
mkdir -p -m 700 "$dir"
cd "$dir"
ls -A
```

If the directory is empty, run `claude --safe-mode --ax-screen-reader --tools ""` there. Review the trust prompt yourself, run `/usage`, then exit. The extension never accepts a trust or login prompt. It needs macOS Expect and a Claude Code version supporting those flags and the English usage screen. If the screen changes, some readings may be unavailable.

## Data and permissions

The extension checks enabled providers roughly every three minutes while the widget or detail view is open, with earlier retries after failures and window changes. Use **Refresh Usage** after switching accounts. The command-line tools must be available in your local bin directory, Homebrew or `/usr/local/bin`. Codex can also use the application bundle.

- Codex uses the [documented app-server rate-limit request](https://developers.openai.com/codex/app-server/#6-rate-limits-chatgpt), `account/rateLimits/read`, over standard input and output. Only usage windows, the plan label, the available reset count and the earliest eligible expiry are retained.
- Claude Code runs in safe mode with tools disabled. The helper reads the [built-in /usage command](https://code.claude.com/docs/en/commands) through its terminal screen. It uses the text layout, which can vary across CLI versions. The reader requests Asia/Shanghai timestamps and converts them to the selected display time zone.
- The signed-in tools may contact their respective providers. The extension opens no network listener, reads no account credentials, and discards raw output, account identifiers, credit IDs and balances. It stores reduced readings and display choices in Raycast.
- If you already have the separate `Reset Countdown.app` on your Desktop, an action can open it. The widget and command work without it.

This project is independent of Raycast, Anthropic and OpenAI.
