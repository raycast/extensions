# Team Time Changelog

## [Add Team Time Widget] - {PR_MERGE_DATE}

- Added a Team Time widget that shows saved city times in Root Search.
- Added city nicknames in Edit Label, such as NYC for New York City.
- Widget rows show flag, nickname or city, and local time.
- Updated `@raycast/api` to 2.18 so the extension can use widgets.

## [Fix Hong Kong and Macau Flags] - 2026-06-01

- Split Hong Kong SAR and Macau SAR out of the China entry into their own country entries with ISO codes `HK` and `MO`, so they show their own flags instead of the China flag.
- Switched Hong Kong SAR to the `Asia/Hong_Kong` time zone and Macau SAR to `Asia/Macau`.

## [Fix Edit Label input] - 2026-05-19

- Fixed the Edit Label command so custom flag fields accept typed input reliably.

## [Add China Special Administrative Regions as Cities in China Timezone] - 2026-04-30

- Added two records (Hong Kong SAR, Macau SAR) to [src/world_cities_timezones.json].

## [Menu Bar Title Group Count Preference and Team Time Menu Bar Functionality] - 2025-11-21

- Added a new preference for the number of time groups to display in the menu bar title.
- Implemented the Team Time Menu Bar feature to show team flags and current times.
- Updated dependencies to the latest versions.
- Refactored ESLint configuration to use the latest Raycast ESLint config.
- Improved code readability by changing "Move Up" to "Move up" in the action panel.

## [Add two countries and allow for reordering saved times] - 2025-03-19

- Support for reordering saved locations with keyboard shortcuts (Shift+Cmd+↑ and Shift+Cmd+↓)
- Added timezone data for Australia and Democratic Republic of the Congo

## [Initial Version] - 2025-03-17

- Add "Team Time" command to display current times for different cities
- Add "Manage Time Zones" command to add/remove cities
- Add "Edit Label" command to customize time zone display
- Include preference for 12-hour or 24-hour time format
- Implement automatic refresh every minute
