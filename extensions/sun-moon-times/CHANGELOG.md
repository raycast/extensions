# Sun/Moon Times Changelog

## [v1.5.0] - {PR_MERGE_DATE}

-   Add an optional approximate current-location favorite using macOS Location Services
-   Keep the location favorite pinned first in the city list and widget, with coordinates and time zone refreshed while either is open

## [v1.4.6] - 2026-12-23

-   Remove the hourly hidden-widget refresh; calculate locally when the widget is shown to avoid unnecessary background runs

## [v1.4.5] - 2026-12-22

-   Show one city per native widget page with sunrise and sunset prominent and moon times below

## [v1.4.4] - 2026-12-22

-   Redesign favorite sun times with clean, compact rows focused on sunrise, sunset, moonrise, and moonset

## [v1.4.3] - 2026-12-22

-   Use native widget paging for favorite city tiles and clarify the page indicator behavior

## [v1.4.2] - 2026-12-22

-   Show one favorite city at a time with previous and next actions
-   Use a status card layout to display each city's sun and moon times clearly

## [v1.4.1] - 2026-12-22

-   Update favorite cities reactively in the widget without polling
-   Keep favorites synchronized between the widget and the main command

## [v1.4.0] - 2026-12-22

-   Add a native Root Search widget showing daily sun and moon times for favorite cities

## [v1.3.0] - 2023-05-14

-   Add option to quickly open location on timeanddate.com
-   Change favorite shortcut to `cmd + shift + f` to avoid conflicts with the new option

## [v1.2.1] - 2023-04-27

-   Fix bug where the calculated times were off by one day
-   Small fixes and improvements

## [v1.2.0] - 2023-04-22

-   Add date picker to select a date other than today
-   Some minor improvements

## [v1.1.0] - 2023-04-14

-   Change detail view to use List.Detail instead of a separate view

## [v1.0.0] - 2023-03-24

-   Search for a city and display detailed info for the sun and moon
-   Add and remove cities from your favorites list
-   Change the order of the cities in your favorites list
