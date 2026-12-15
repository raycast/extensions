# FlyCheck Changelog

## [Fix Visibility Units] - {PR_MERGE_DATE}

- Fixed visibility always being shown in miles. Stations that report in meters (e.g. `9999`) showed "10 miles" instead of "Greater than 10,000 meters"; the decoded text from CheckWX is now shown as reported. When CheckWX sends no text, the raw METAR is used to tell `9999` (10 km or more) apart from `10SM` (10 statute miles)
- Missing visibility now shows "N/A" instead of "0 miles"

## [Initial Version] - 2026-02-16
