# CLIProxyAPI Changelog

## [Improve Quota Labels and Chart Continuity] - {PR_MERGE_DATE}

- Shorten quota window labels (`7d`, `5h`, and compact Antigravity labels like `Claude/GPT 7d`) so inline limits and headers fit cleanly.
- Order `7d` above `5h` across Details, Limits, and Overview while keeping model groups together (with Gemini limits at the top).
- Connect missing-data gaps linearly in Forecast charts and draw Drain Rate at `0` for hours without observations, including before history is available.

## [Fix Author Attribution] - 2026-10-29

- Correct the author to Richard Voigtmann’s Raycast account.

## [Initial Version] - 2026-10-29

- Manage CLIProxyAPI accounts, quotas, cooldowns and rate-limit resets.
- View provider quota summaries, hourly usage and forecasts with optional background history collection.
