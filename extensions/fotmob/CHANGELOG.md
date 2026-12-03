# Changelog

## [Match Day from ESPN] - {PR_MERGE_DATE}

- Match Day lists matches from ESPN's public soccer scoreboard, because FotMob's match list API now rejects requests without a signed header (401); matches are kept by your local date, and favorite leagues still come first
- Show Match Details and the team actions on a Match Day match find the same match on FotMob and open it there; View Match on ESPN (⌘O) opens ESPN's page

## [Fix missing page data] - {PR_MERGE_DATE}

- Fix team, league, player and match pages failing with "FotMob page data was not found" after FotMob added an attribute to its page data tag

## [Favorite leagues first in Match Day] - 2026-11-09

- List favorite leagues first in Match Day and its league dropdown, marked with a "Favorite" subtitle

## [Fixes] - 2026-11-09

- Fix League Table and Favorite League Tables crashing after FotMob changed the shape of its league table data
- Make the "Search Leagues" action in Favorite League Tables open a league search instead of only showing a hint
- Remove a league from Favorite League Tables immediately instead of after reopening the command

## [Fixes] - 2026-05-14

- Fix Match Day, Match Detail, Team Detail, and League Table data fetching after FotMob endpoint changes

## [Security Fix] - 2026-03-17

- Bump lodash/lodash-es to fix prototype pollution vulnerability (CVE-2025-13465)

## [Updates] - 2025-12-15

- Add Windows support
- Update (dev) dependencies
- Fix issue [#23660](https://github.com/raycast/extensions/issues/23660) where Match day command is not working

## [1.0.0] - 2025-11-24

### Added
- Match Day view to see current match schedule and results
- Favorite teams, players, and leagues management
- Search functionality for teams and players
- Player detail view with comprehensive statistics
- Team detail view with team information and squad
- League table view with standings
- Match detail view with match statistics
- Favorite upcoming matches view
- Favorite league tables view
- Support for Fotmob API integration

### Features
- ⚽ View match schedules and results
- 🏆 Track league tables and standings
- 👤 Search and view player details
- 🏟️ Search and view team information
- ❤️ Manage favorite teams, players, and leagues
- 📊 Detailed match statistics and information
- 🔍 Comprehensive search functionality

### Technical
- Built with TypeScript and React
- Raycast API integration
- ESLint and Prettier configuration
- Comprehensive error handling
- Responsive UI components

## [1.0.1] - 2025-10-13

- Remove cross-fetch
- Update packages