# Lancetta Changelog

## [Widgets] - {PR_MERGE_DATE}

- Agent Quota widget: each agent's 5-hour and 7-day windows as rings in Root Search, used or left as Lancetta shows them, with Lancetta's forecast in the tooltips
- Quota Trend widget: each window as a line from its opening to now, with a warning icon when Lancetta's forecast says the pace runs out before the reset
- Updated to `@raycast/api` 2.16.1

## [Initial Version] - 2026-12-03

- Show Quota: each agent's 5-hour and 7-day windows, per-model weeks, refusals and Lancetta's suggestions with their windows, with Lancetta's week charts and 5-hour clock in a side pane
- Agent Sessions: the Claude Code and Codex sessions working and waiting on you, in Lancetta's own columns and Concluded list, opened in your terminal with the command Lancetta gives
- Token Usage: Claude Code's tokens per day and per project, current without opening Lancetta
- Codex Processes: the Codex plugin's app-server trees and the orphans holding memory
- `@lancetta` AI tools for quota, sessions, tokens and processes
- Needs Lancetta 0.70 or later, whose exports it reads, and says so when the installed Lancetta is older
