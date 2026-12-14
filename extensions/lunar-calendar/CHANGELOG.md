# Chinese Lunar Calendar Changelog

## [New Widget & Fixes] - {PR_MERGE_DATE}

- Add a widget showing today's solar/lunar date, workday or holiday status, and festivals/solar terms
- Make clicking the widget or any of its items open the calendar on today's month
- Upgrade to Raycast API 2.16 and share holiday data between the calendar command and the widget
- Fix missing holiday badges for next-year dates shown at the end of the December view
- Guard widget refreshes against slow holiday requests with a timeout so the card completes with cached or local data

## [Fix] - 2026-11-17

- Fix dark mode colors not updating correctly

## [Changed] - 2026-11-06

- Refactor calendar header title to Chinese format
- Fix missing holidays/workdays for cross-month dates
- Fix non-current month contrast and theme cache

## [Changed] - 2026-11-06

- Updated the national holiday API provider to improve accuracy and response reliability.

## [Fix] - 2026-10-13

- Fixed responsive theme color rendering when switching between Light and Dark mode.

## [Initial Version] - 2026-10-13

- Initial release of Lunar Calendar extension
- Support Chinese Lunar calendar display with solar terms and holidays
