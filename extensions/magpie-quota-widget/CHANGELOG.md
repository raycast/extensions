# Magpie Quotas Changelog

## [Improve Quota Reliability, Account Isolation & Icon Extraction] - {PR_MERGE_DATE}

- Isolate quota and balance matching to the active, enabled account or key to prevent reading data from another account
- Handle per-provider read failures safely with bounded fallback and automatic retry, and mark reset or 24-hour-old readings as stale
- Support Zstandard-compressed (ZIP method 93) icons from newer Magpie builds with versioned cache upgrades
- Batch icon resolution and reduce redundant file reads during refreshes

## [Initial Version] - 2026-12-10

- Add Magpie Quotas widget displaying connected Magpie providers with their icon, name, and quota percentage or pay-as-you-go balance
- Add a widget preference to switch percentage display between Remaining (%) and Used (%)
- Read local Magpie configuration and quota files without making extra upstream API requests
- Dynamically extract and cache provider icons from the local Magpie installation
