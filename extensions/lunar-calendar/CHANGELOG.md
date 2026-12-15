# Chinese Lunar Calendar Changelog

## [Changed] - {PR_MERGE_DATE}

- Show every festival from the lunar calendar library instead of a hardcoded whitelist (e.g. Valentine's Day, Longtaitou, Mother's Day, Christmas)
- Show multiple festivals on the same day together and keep long festival labels inside the calendar cell
- Show the complete festival list in the widget accessory tooltip when several names are too long to fit
- Always hide observance / international days (消费者权益日, 全国中小学生安全教育日, 全国助残日, 全民国防教育日, 世界住房日) in both the calendar and the widget; Western festivals remain visible

## [New Widget & Fixes] - 2026-12-14

- Add a widget showing today's solar/lunar date, workday or holiday status, and festivals/solar terms
- Make clicking the widget or any of its items open the calendar on today's month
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
