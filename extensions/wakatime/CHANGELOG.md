# WakaTime Changelog

## [Widgets, Coding Insights, Windows, and Raycast AI] - {PR_MERGE_DATE}

- Add **Coding Today**, **Coding Trend**, and **Time Breakdown** to Root Search to track a daily goal, see your weekly trend, and compare languages, projects, or editors.
- Sign in to WakaTime from Raycast. Existing personal tokens and custom server API keys still work.
- Explore daily activity, languages, projects, editors, categories, and operating systems in **Show Coding Insights** or open charts from **Show Summary**.
- Use summaries, charts, and leaderboards on Windows.
- Ask Raycast AI about your coding time, busiest days, and time spent by project or language.
- Compare today with yesterday in your WakaTime timezone, including languages used on only one day.
- Open Coding Insights or extension preferences from the macOS menu bar when a request fails.

## [Fixes Avatar Images] - 2026-04-20

### Fixed

- Replaced the non-working `photo_public` field with `is_photo_public` from the WakaTime API when rendering user avatars.

## [Summary Command Fixes] - 2025-04-17

- Upgrade to `@raycast/api` - v1.96.0

### Added

- Use of `getAvatarIcon` util to generate fallback icons

### Fixed

- Handles API reported with the `errors` property key

## [Customizing API Endpoint] - 2025-02-28

### Added

- Add support for customizing the API endpoint

## [Fixes Data Range Names] - 2023-02-18

### Fixed

- Change the property name used to access data ranges

## [Update API Regex] - 2023-01-02

### Fixed

- Update Regex to validate API keys

## [Added screenshots] - 2022-11-17

## [New Features and Fixes] - 2022-08-06

### Added

- Added Pagination to Leaderboards.
- Added Details to User's Activity Change.
- Replace user's email with timezone in accessory.
- Allow use of extension without `apiKey` in some commands.

### Fixed

- Fixed Sorting of Recent Projects.
- Fixed `NaN%` in activity change

## [Add Today Summary Menu Bar Command] - 2022-07-30

- 🚀 Add Today Summary Menu Bar Command

## [Initial Version] - 2022-05-04
