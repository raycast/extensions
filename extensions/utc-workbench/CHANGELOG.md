# UTC Workbench Changelog

## [Fix rounded durations] - {PR_MERGE_DATE}

- Durations and relative times just under a unit boundary now carry into the next unit, so they read "2m" or "1h" instead of "1m 60s" or "59m 60s".

## [Initial Version] - 2026-05-26

Initial release.

- Interpret Unix, ISO 8601, and other common timestamp formats
- Reconstruct event timelines from pasted logs
- Save and restore sessions
- Export timelines to CSV, JSON, and Markdown
