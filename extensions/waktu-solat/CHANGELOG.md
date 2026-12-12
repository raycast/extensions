# Waktu Solat Changelog

## [Widgets and Prayer Preferences Addition + Bug Fixes] - {PR_MERGE_DATE}

- Add Root Search widgets for a current-prayer countdown and today's prayer schedule.
- Add a preference to show or hide Imsak across commands and widgets.
- Keep the previous day's Isya shown until today's first visible prayer begins.
- Reload the daily widget automatically when Malaysia's calendar day changes.
- Fix the countdown progress for prayers after the first prayer and across midnight.
- Truncate long zone names in the dropdown to prevent them from extending past the panel border.

## [Waktu Solat API Migration and Zone Persistence Fixes] - 2026-10-23

- Switch prayer times and zones to `api.waktusolat.app`, replacing e-solat.gov.my; cache under new `v2` keys.
- Fix the zone resetting to JHR01 on reopen, and show zones as `CODE - Name` in the dropdown.
- Fix a 404 from an empty zone id and a React key warning in the menu bar.
- Refresh the menu bar every 10 seconds so zone changes appear without a manual reload.
- Upgrade `@raycast/api` and `@raycast/utils`, fix lint errors, and remove `node-html-parser`.

## [Raycast v2 Upgrade and Reliability Improvements] - 2026-10-23

- Improve initial loading, loading indicators, and empty states for prayer times.
- Add user-visible error handling when JAKIM prayer-time or zone data is unavailable.
- Add a working refresh action for prayer times.
- Centralize network requests, JSON caching, cache invalidation, and error toasts in a shared loader module.
- Cache prayer times by zone and year, with support for forced refreshes.
- Cache prayer zones and recover automatically from invalid cached data.
- Ignore stale prayer-time requests when switching zones quickly.
- Preserve the currently displayed prayer times when a forced refresh fails.
- Treat empty zone-list responses as failed loads so they are not cached permanently.
- Use options objects for the shared `fetchResource` and `loadCached` APIs.
- Share stored-zone prayer-time loading between the main command and menu bar command.
- Modernize prayer-time parsing and formatting with `date-fns`, including current, next, and relative-time indicators.
- Improve the menu bar presentation with configurable templates, current/upcoming/past sections, loading states, and empty states.
- Add a menu bar preference to choose between white and black mosque icons.
- Modernize dependencies and development tooling.

## [Update] - 2024-01-16

- Fix some issue and logic on menubar
- Monotone icon in menubar

## [Update] - 2023-12-17

- Refine menubar
- Include more user preference options
- Change icon
- Sync selected zone between commands and menubar

## [Update] - 2023-10-11

- Added View Waktu Solat on Menu Bar

## [Initial Version] - 2023-07-26
