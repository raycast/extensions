# World Clock Changelog

## [Cleaner City Search] - {PR_MERGE_DATE}

- Search results no longer repeat a city's timezone in an Other section. Raw timezones, such as UTC or Europe/Rome, show only when no city matches.
- The top match is selected as you type, without the list jumping when cities load.
- Cities show their country, such as Milan Italy, instead of their region.
- The List detail replaces the white clock card with a large time in your theme's text color, a 24-hour bar that marks daylight and the current hour, and the date with the time difference from you, such as "Tomorrow, Mon, Dec 21 · 13h ahead".
- Grid layout shows starred timezones and search results as the same transparent card: a large time over a small 24-hour bar, drawn digital or analog. This replaces the black and white cards and the sun and moon clock icons.
- Grid, List, and menu bar titles show city names, such as Berlin instead of Europe/Berlin.
- Grid and List times show how far they are from you, such as "Tomorrow · 14h ahead" or "Same time as here".
- Switch between List and Grid layout with ⇧⌘L (Ctrl+Shift+L on Windows), and between digital and analog cards with ⇧⌘A (Ctrl+Shift+A). The actions are also in empty search results. Your choice is kept across launches; the preferences set the default.
- Grid layout shows 5 columns by default.
- New Store screenshots.

## [Instant Time and More Cities] - 2026-12-20

- Query World Time and the menu bar now compute times on your computer instead of calling TimeAPI, so selecting a timezone shows its time at once, also offline.
- Every timezone in the list shows its current time.
- The List detail shows a digital clock, light by day and dark at night, like the starred clock cards.
- Starred timezones now follow daylight saving time changes.
- The initials in List icons are now centered.
- Search more than 7,000 cities, such as Portland or Hsinchu, and star a city to save it with the city name as its alias.

## [Clock Cards and City Search] - 2026-12-18

- Added the Starred Card Style preference, which shows starred timezones as digital or analog clock cards in Grid layout.
- Timezones can now be found by common city names, such as San Francisco, Mumbai, or Beijing.

## [Windows Support and Bugfixes] - 2025-11-18

- Added Windows support for the World Clock extension.
- Fixed a bug where time zone copying did not work as expected in grid layout.

## [Bugfix & Maintenance] - 2025-07-16

- Avoid accessing the `.map` function on possibly undefined data
- Bump all dependencies to the latest

## [Optimization Extension] - 2025-04-29

- Supports non-integer time zone offset

## [Refactor Extension] - 2025-01-20

- Refactoring extensions to replace the api used, now using [TimeAPI](https://www.timeapi.io)

## [Fix Star Half Hour Time Zone] - 2024-10-04

- Fix the bug that the half-hour time zone is not included in starred time zones

## [Fix Half Hour Time Zone] - 2024-09-24

- Fix the bug that the half-hour time zone is not included in current time

## [Update Refresh interval] - 2024-07-30

- Update the refresh interval to 10 seconds

## [Update Extension Icon] - 2024-07-30

- Support set avatar for starred time zones
- Support duplicate starred time zones
- Show the first starred time zones in the menu bar
- Update the extension and command icons

## [Update Memo Icon] - 2023-10-16

- Now the Grid view will show the memo icon

## [Sort Time Zones] - 2023-05-30

- Starred time zones support sorting

## [Update Date Format] - 2023-01-02

- Add more date formats

## [Update Raycast API] - 2022-12-02

- Update Raycast API version to 1.44.0

## [Add Menu Bar command] - 2022-09-05

- Add Menu Bar command: Query World Time

## [Add Grid layout] - 2022-06-22

- Add Grid layout for Query World Time command
- Add more time info, like how many hours ago, day or night

## [Fix 24hour bug] - 2022-06-18

- Fix 24hour bug
- Add new action for Query World Time: Toggle Details

## [Add feature: adding aliases to time zones] - 2022-06-10

- Add feature: you can set aliases for starred time zones now
- Add new preference: Hour 24
- Optimize list loading speed

## [Initial Version] - 2022-05-26

- Query the current time of a region, ip or domain.
