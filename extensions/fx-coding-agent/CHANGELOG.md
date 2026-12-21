# Fx Coding Agent Changelog

## [Improve Usage] - {PR_MERGE_DATE}

- Show the most used model in the Usage widget, and move input and output tokens to the Tokens tooltip.
- Show an empty state instead of zeros when there was no usage in the last 7 days, or when fx is signed out.
- Fix the period options in View Fx Usage: they are now Today, Last 7 Days, and This Month, matching what fx accepts.
- Show how to sign in instead of zeros in View Fx Usage when fx is signed out.

## [Add Widgets] - {PR_MERGE_DATE}

- Added a Usage widget showing spend, tokens, and requests for the last 7 days.
- Added a Recent Sessions widget that lists your latest fx sessions and resumes one in Terminal when selected.

## [Fix Request Cancellation] - 2026-10-12

- Stop active Ask Fx requests and their child processes when leaving the result view, starting another request, or using the Cancel action.
- Ensure timed-out requests stop their tools and cannot return partial JSON as a successful response.

## [Initial Version] - 2026-08-24

- Added complete saved conversation history to session details, including every user and fx turn plus compact tool activity.
- Replaced raw Usage and Health JSON screens with searchable native Raycast lists, metadata, status colors, token breakdowns, and per-model usage.
- Added session actions to rename through fx's interactive `/rename` command, resume with recording, and create a recovered session copy.
- Kept raw diagnostic and usage JSON available as copy actions for troubleshooting.
- Fixed inline previews to use Raycast's supported `List.Item.Detail` component.
- Added commands to search and resume sessions, ask fx, open interactive sessions, check health, and view usage.
- Added Raycast AI tools to list sessions, inspect session history, and delegate confirmed coding requests to fx.
- Added actionable installation guidance and a confirmed Terminal installer action when fx is unavailable.
- Added extension preferences for the fx executable and default workspace.
