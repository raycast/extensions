# CLIProxyAPI Changelog

## [Show Cached Quotas During Refresh] - {PR_MERGE_DATE}

- Show cached accounts and quotas while the loading bar tracks the refresh.
- Keep the last available readings visible and label timeouts in the Provider Quota widget.

## [Provider Quota Widget] - 2026-12-11

- Show remaining weekly or five-hour quota for selected providers in Raycast’s widget row.
- Show upcoming resets with a compact date and account breakdown on hover.
- Share recent quota readings across the widget, Accounts view, and background history collector.

## [Improve Quota Labels and Chart Continuity] - 2026-12-09

- Shorten quota window labels (`7d`, `5h`, and compact Antigravity labels like `Claude/GPT 7d`) so inline limits and headers fit cleanly.
- Order `7d` above `5h` across Details, Limits, and Overview while keeping model groups together (with Gemini limits at the top).
- Connect missing-data gaps linearly in Forecast charts and draw Drain Rate at `0` for hours without observations, including before history is available.

## [Fix Author Attribution] - 2026-10-29

- Correct the author to Richard Voigtmann’s Raycast account.

## [Initial Version] - 2026-10-29

- Manage CLIProxyAPI accounts, quotas, cooldowns and rate-limit resets.
- View provider quota summaries, hourly usage and forecasts with optional background history collection.
