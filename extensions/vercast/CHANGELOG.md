# Vercast Changelog

## [Project Insights Widgets] - {PR_MERGE_DATE}

- Add Web Analytics, Cron Jobs, and Speed Insights commands and Root Search widgets with saved project selection, traffic comparisons, UTC cron estimates, and production p75 Web Vitals.

## [Widgets] - 2026-12-13

- Add Vercel Deployments and AI Gateway Usage Root Search widgets for deployment states and selected-team usage from the last 12 hours.

## [2.21] - 2026-11-11

- Added `Service Status` command to check Vercel's service status, active incidents, scheduled maintenance and recently resolved incidents
- Renamed `Menu Bar Deployments` to `Deploy & Status`: below the deployments it now shows Vercel's service status, active incidents and affected components, and flags an ongoing issue next to the menu bar icon
- Added a `Get Service Status` AI tool, so you can ask whether Vercel is having an incident
- `Deploy & Status` shows each deployment's short commit, with the commit message as tooltip, so deployments of the same branch can be told apart (two identical rows were also drawn indented)

## [2.20] - 2026-08-03

- Added AI Gateway leaderboards for popular models and creators
- Added an AI Gateway Playground for sending prompts to language models
- Improved AI Gateway model discovery with Vercel’s documented JSON catalog

## [2.19] - 2026-06-29

- Fix deployment fetching for selected Vercel teams by including team slugs in deployment API requests
- Improve deployment list and menu bar errors when Vercel returns API failures
- Improve environment variable target handling in forms and AI tools

## [2.18] - 2026-05-27

- Use orange status dot for in-progress deployments (building/initializing) for better contrast with ready (green)
- Added `Copy URL` action to deployment detail view

## [2.17] - 2026-02-20

- Added `Cancel Deployment` action to deployments

## [2.16] - 2026-02-15

- Added `Search AI Gateway Logs` command

## [2.15] - 2026-01-29

- Added `Search AI Gateway Models` command

## [2.14] - 2026-01-20

- Removed token length validation as vercel tokens can now be longer
- Update `Check Domain Availability` command to use the new Vercel API
- Added `Visit on Vercel` action to projects and domains lists

## [2.13] - 2026-01-05

- Added `Open Latest Deployment` command to open the latest deployment target or the Vercel dashboard

## [2.12] - 2025-12-12

- Added Recent Deployments Menu Bar

## [2.11] - 2025-08-27

- Bump deps to latest
- Upgrade eslint config to new flat format
- Make available on Windows

## [2.11] - 2025-08-14

- Avoid broken links by removing personal account from the team switcher following Vercel's [personal team change](https://vercel.com/changelog/2024-01-account-changes).

## [2.10] - 2025-04-09

- Added `Check Domain Availability` command and AI tool to check if a domain is available

## [2.9] - 2025-03-12

- Update items in `Search Components`
- Fix extension stuck loading when Token Length is invalid
- Fix extension would crash when Token invalid

## [2.8] - 2025-02-21

- Added AI tools

## [2.7] - 2025-01-14

- Fixed deployment state fetching for team deployments
- Fixed screenshot fetching for team deployments

## [2.6] - 2024-08-12

- Add `Search Domains` command for quickly viewing your Domains

## [2.5] - 2023-05-03

- Add "Copy URL" Action to Deployments

## [2.4] - 2023-04-12

- Fixed persistency of the selected team

## [2.3] - 2023-03-28

- Added gray dot icon for queued deployments

## [2.2] - 2022-09-08

- Added a new command: `Search Components` for quickly searching and accessing the Vercel design library

## [2.1] - 2022-08-17

- Added branch name to entries

## [2.0] - 2022-08-10

- Two new commands: `Search Projects` and `Search Deployments`
- See a detailed view when you Inspect a Deployment, complete with a screenshot and metadata
- Edit, add, view, and delete your environment variables
- Change your selected team via a dropdown menu
