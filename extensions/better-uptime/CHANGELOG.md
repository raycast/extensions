# Better Stack Changelog

## [Incident actions and Raycast AI actions] - {PR_MERGE_DATE}

- Acknowledge, resolve and reopen incidents from the Incidents command
- Show an incident's timeline in the Incidents command
- Add a status filter, search and an error view to the Incidents command
- Raycast AI can now acknowledge and resolve incidents and create monitors, and asks you to confirm first
- Raycast AI now gets only the details it needs about monitors, heartbeats and incidents, and never a heartbeat's ping URL

## [Switch Team and on-call dates in Raycast AI] - {PR_MERGE_DATE}

- Add a Switch Team command to choose one team, or all teams, for every command, widget and AI tool
- Show which team a monitor, heartbeat or incident belongs to when all teams are shown
- Raycast AI can now answer who's on call on specific days and weeks, including past ones
- Tell Raycast AI your time zone, so it can show shift times in it
- Show each team's logo at the end of a row in the On Call Now widget instead of its name, with the name in the tooltip
- Group the On Call Now widget's rows by team when your token covers several teams, with up to three rows per team

## [On-call in Raycast AI and widget rows] - {PR_MERGE_DATE}

- Add a tool so Raycast AI can answer who's on call now and who's up next
- Show the On Call Now widget as rows, with who's on call now followed by who's up next
- Clicking a row in the On Call Now widget now opens the On-Call Schedule command instead of the Better Stack dashboard, which is still in the action panel

## [Widgets and on-call] - {PR_MERGE_DATE}

- Add a Status widget that shows whether your monitors and heartbeats are up, and which ones are down
- Add an Ongoing Incidents widget, with actions to acknowledge and resolve incidents
- Add an On Call Now widget that shows who's on call for each schedule
- Add a Response Time widget that charts your monitors' response times over the last 24 hours
- Add an On-Call Schedule command to see who's on call now and who's up next
- Update to the latest Raycast API

## [Monitors and heartbeats update] - {PR_MERGE_DATE}

- Move to the latest Better Stack API for monitors, heartbeats, their groups and incidents
- Add an optional Team ID preference for API tokens that can access more than one team
- Add a Monitor Current Tab command to add a monitor for the page open in your browser
- Add more monitor types to Add Monitor (expected status code, keyword, TCP, UDP, SMTP, POP3, IMAP and DNS), along with groups, regions and request timeouts
- Add actions to pause and resume monitors and heartbeats
- Add an Open in Better Stack action to monitors, heartbeats and incidents
- Add a status filter to monitors and heartbeats, and show the ones that are down first
- Show all monitors and heartbeats instead of only the first 50, including in Raycast AI
- Show monitors and heartbeats right away from the last time they loaded, while they refresh
- Show heartbeat periods and check frequencies as durations like "3 hours"
- Add Add and Refresh actions to the monitor and heartbeat lists, and keep drafts in Add Monitor
- Check the period and grace in Add Heartbeat before sending them
- Stop offering Open URL in Browser for monitors that check a host instead of a URL
- Show the API's error message when Raycast AI can't load heartbeats or incidents

## [Rebrand to Better Stack] - 2026-10-27

- Rename the extension from Better Uptime to Better Stack and use Better Stack's icon
- Keep the commands showing up when searching for "Better Uptime"
- Switch to Better Stack's API domain
- Update the API token instructions to point to Better Stack's team-based Incidents API tokens

## [Windows support and fixes] - 2026-10-25

- Add Windows support
- Update to Raycast API 2
- Fix Add Monitor never submitting, and offer the check frequencies and ping timeouts the API accepts
- Show form errors inline in Add Monitor, Add Incident and Add Heartbeat
- Ask for confirmation before deleting monitors, incidents and heartbeats, and add a shortcut for deleting
- Stop Delete Incident being the default action for incidents without a URL
- Make Copy Heartbeat URL the default heartbeat action, and remove Open Heartbeat URL in Browser since opening the URL sends a heartbeat
- Show the API's error message when a request fails, and stop crashing on network errors
- Stop sending monitor credentials (basic auth, request headers and body, proxy host, and Playwright scripts and variables) to Raycast AI

## [Extension overhaul] - 2026-01-27

- Add grouping support for monitors, heartbeats, and incidents with group names from API
- Add pagination for incidents with separate unresolved/resolved sections
- Improve incidents by adding color-coded status icons and details (timeline, duration, regions, resources)
- Improve monitors by adding regions and HTTP method
- Replace emojis with native Raycast icons and colors
- Improve metadata organization and readability across all list commands
- Update screenshots to reflect changes

## [Update] - 2025-02-21

- Add AI features

## [Update] - 2025-01-29

- Update the Raycast API and general small improvements

## [Update] - 2022-08-15

- Add the ability to create/delete monitors, incidents and heartbeats from within Raycast

## [Added Better Uptime] - 2022-06-17

- Initial version code
