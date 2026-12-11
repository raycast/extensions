# F1 Standings Changelog

## [Added widgets] - {PR_MERGE_DATE}

- Add driver standings widget
- Add constructor standings widget
- Add next race widget

## [🐞 Fixed "Could not load seasons" error] - 2026-11-30

- Send a custom `User-Agent` with API requests, as the Jolpica API now rejects default user agents such as `node-fetch`

## [🏃‍♂️‍➡️ Added Sprint Qualifying Times] - 2025-07-05

- Added Sprint Qualifying Times
- Choose Time Format in Race Schedule Command (16:00 or 4:00 PM)

## [🐞 Fixed default values for AI tools] - 2025-05-02

- Fixed default values for AI tools

## [🧠 Added AI Extensions] - 2025-04-28

- Added AI extensions to Formula 1

## [🌐 Switched to new API] - 2025-01-28

- Due to deprecation of the Ergast API now using the replacement: https://api.jolpi.ca/ergast/f1/

## [📆 Add change date format option] - 2024-05-19

- Add the option to change the date format from `MM:DD:YYYY` to `DD:MM:YYYY`.
- Move upcoming races to the top and past races to the bottom of the table.

## [🕦 Show Weekday with date and time] - 2024-03-05

- Show weekday along with date and time as there are many races which does not start on usual weekend schedule

## [🕦 Show Fastest Lap] - 2024-02-26

- Fixed an error when displaying DriverStats for not started seasons

## [🕦 Show Fastest Lap] - 2023-03-20

- If available the fastest lap is now shown in race results

## [🕦 Show DNFs] - 2023-03-19

- Updates race results page to show not just the number of points a driver's earned, but also their status (`DNF`, `+1 Lap` etc)

## [🏎️ Open on Formula1.com and Wikipedia] - 2022-05-21

- Add Wikipedia and formula1.com links to action panels in Race Schedule

## [📊 Update race sessions styling] - 2022-05-19

- Updates styling for the race dates detail view

## [📆 Add to Apple Calendar] - 2022-04-25

- Add a new action to add all events related to a race week to a given calendar thought the Apple Calendar app.

## [🏎️ Open on Formula1.com] - 2022-03-30

- Add new action to open driver standing/constructor standing/race results on Formula1.com
- Add custom empty views

## [⌚ Display time and date for races and sessions when available] - 2022-03-22

- Show race dates
- Open season-specific race URLs

## [🍂 Allow switching between all F1 seasons] - 2022-03-14

- Allow browsing through all seasons instead of only the current one
- Show race/constructor/race flags

## [🐞 Race Schedule fixes] - 2022-03-01

- Show an error if no races where found in Race Schedule
- Remove localization from dates in Race Schedule

## [🏁 Added Race Schedule command] - 2022-02-28

- Add Race Schedule

## [🎂 Added F1 Standings] - 2022-02-21

- Initial version
