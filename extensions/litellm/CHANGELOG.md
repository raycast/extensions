# LiteLLM Changelog

## [Widgets, Automatic Budgets and Menu Bar Preferences] - {PR_MERGE_DATE}

- Add **Daily Spend** and **Monthly Spend** widgets for Root Search, with monthly budget progress
- Use a shorter request timeout for widget refreshes
- Update to Raycast API 2.16

- Retrieve the user budget automatically with a shared 24-hour stale-while-revalidate cache
- Invalidate cached budget and usage when the API key or Base URL changes
- Select daily or monthly menu bar spend, independently toggle its budget percentage, and refresh every 1, 5, or 15 minutes
- Show the monthly limit, remaining amount, reset date, and month-to-date percentage in Usage and sharing
- Keep cached data visible during refreshes and show budget failures without hiding usage

## [Initial Version] - 2026-08-24

- Menu bar command showing today's LiteLLM spend with a per-model breakdown
- Usage command with spend / tokens / requests for today, last 7 days, and last 30 days
- Optional monthly budget to show month-to-date percentage
