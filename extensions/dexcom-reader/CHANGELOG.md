# Dexcom Reader Changelog

## [Taller Glucose History Chart] - {PR_MERGE_DATE}

- Fit the Glucose History chart's scale to your readings and your Low and High thresholds, instead of always starting at 40 mg/dL and jumping to 300 or 400 when a reading goes above your High threshold, so changes in your glucose are easier to see

## [Glucose Widgets] - 2026-12-14

- Add a Glucose History widget: the latest reading and trend over a chart of the last 1–24 hours, colored by where the latest reading sits against your thresholds, drawn as a line or as dots
- Add a Current Glucose widget: the latest reading and trend in large type
- Add a Unit setting (mg/dL or mmol/L), and Low and High threshold settings that tag each reading in the list as Low, In range or High and color the chart
- Fix the list retrying without limit when Dexcom refused a request, which could get requests rate limited
- Fix a crash when Dexcom turned a sign-in away
- Show a clear message when Dexcom is limiting requests, instead of retrying
- Keep the Dexcom session per account and region, so changing accounts in settings no longer shows the previous account's readings
- Remove the Refresh action's "Data refreshed" toast, which appeared before the data had loaded
- Show sign-in and loading errors in the list as a full error
- Stop the list signing in again after Dexcom rejects the password, which counted towards Dexcom's sign-in lockout

## [Fix expired session ID error] - 2025-06-12

## [Initial Version] - 2025-05-30
