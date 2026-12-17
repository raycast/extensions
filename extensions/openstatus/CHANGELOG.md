# OpenStatus Changelog

## [Migrate to the v2 API] - {PR_MERGE_DATE}

- Use the OpenStatus v2 API. Your existing API key keeps working
- "Show Incidents" lists incidents with their title, severity and status. _Mitigate_ replaces _Acknowledge_
- Show all monitor types, including gRPC and heartbeat monitors
- Set the affected page components and their impact on status reports and updates
- Choose whether to notify subscribers about a status report or update
- Dashboard links open app.openstatus.dev
- Fix "Trigger Monitor Execution" reporting success when the run failed

## [✨ AI Enhancements] - 2025-08-06

- Add various AI Tools 
- Modernize extension - chore: remove `node-fetch`

## [Add "Show Incidents" command] - 2025-01-29

- New "Show Incidents" command: _View_ and Acknowledge, Resolve
- "Toggle Details" of a Monitor to see more information
- Show a `Toast` while _triggering a monitor run_

## [Initial Version] - 2025-01-15