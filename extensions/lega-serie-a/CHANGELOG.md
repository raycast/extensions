# Lega Serie A Changelog

## [Calcio at a Glance] - {PR_MERGE_DATE}

- Added the Next Match widget, which counts down to the next Serie A match, of every club or the one you choose, and shows the score and minute while it's played.
- Added the League Table widget, with your favorite club highlighted and kept on the card.
- Added the Matchday widget, with every match of the current matchday, live scores and kick-off times.
- Added the My Club widget, with your favorite club's position, points, next match and recent form.
- Added a Favorite Club preference that League Table and My Club follow.
- Fixed every command after Lega Serie A moved its site and data to a new platform: tables, fixtures and results, clubs, squads and Coppa Italia load again.
- Listed seasons straight from Lega Serie A, so the current season appears as soon as it starts. Tables are available from the 2023/24 season on.
- Showed each club's stadium, with its city, address, capacity and opening year, in Club Details.
- Showed the minute of matches in progress, and marked postponed or canceled matches.
- Removed the International Matches command: Lega Serie A no longer publishes Italian clubs' European matches.
- Showed what went wrong, with a way to try again, when Tables, Fixtures & Results, Coppa Italia or Clubs can't load, instead of an endless spinner or an empty table.
- Removed the API Key preference, which the new data no longer needs.
- Updated the description to match what the extension shows.

## API Modernization - 2025-10-28

- Migrated standings data fetching to API v3.
- Maintained support for the older standings API for historical data spanning the 2022-23 season and backward, ensuring no disruption for older data retrieval.

## [Standings Boost] - 2024-10-10

- Updated standings to always display detailed statistics, including goals for/against, goal difference, and points.
- Enhanced code maintainability and efficiency by utilizing the `usePromise` hook for asynchronous operations.

## [Tournament Tracker] - 2023-02-21

- Added detailed club profiles, including rosters, recent matches, and club history.
- Enhanced fixtures and results page with live match status and broadcaster information.
- Introduced new sections for Coppa Italia and International Competitions, allowing users to follow Italian teams in all major tournaments.

## [Initial Release] - 2023-02-10

- Launched with core features for Serie A standings, match results, and club information.
