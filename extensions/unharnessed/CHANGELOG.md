# Unharnessed Changelog

## [Runs Outside Raycast in the Menu Bar] - {PR_MERGE_DATE}

- The menu bar lists the runs started outside Raycast under Running Elsewhere and counts them in its title, with a Runs Outside Raycast preference to hide them
- A session a finished Raycast run left behind and you resumed in a terminal shows as running outside Raycast again, in the list, the widgets and the menu bar
- A session running outside Raycast shows how long it has run since it was opened or resumed, instead of the age of the session

## [Continue Stopped Runs] - 2026-12-13

- Continue Run starts a stopped run again in the background over the same session: it answers a blocked goal, resumes a paused one, restarts a goal that ended in error or out of budget, or sends a follow-up
- Continue in Background in Resume Session does the same for any saved session no process holds
- Auto-Continue preference: the menu bar continues goals that ended in error or were lost, after the provider's wait, at most twice in a row
- Quota Wait preference, passed as `--background-wait-ms`, so a goal waits out a provider usage limit instead of ending in error
- A run whose goal was completed afterwards in the same session, in a terminal for example, shows as complete instead of keeping its error
- Confirmation alerts cut a long objective or message to one line, so the Start, Continue and Stop buttons stay on screen

## [Root Search Widgets and Editor Choice] - 2026-12-10

- Root Search widgets: Unharnessed Runs (list), Current Run (rows), Goal Budgets (gauges), Usage Today (stats) and Usage Trends (charts of cost, tokens and sessions)
- Current Run widget preferences to follow the newest or oldest working run, and only the runs of one project
- Editor preference to open projects in any app instead of VS Code
- Enter on a session running outside Raycast in a widget opens the Unharnessed Runs list on that session

## [Initial Version] - 2026-12-10

- Start Goal, Autonomous Run and Quick Ask forms that start detached Unharnessed runs inside allowed project folders
- Unharnessed Runs list across every project, with a project filter and the sessions Unharnessed is running outside Raycast
- macOS menu bar with a status dot, the running project and duration, and notifications when a run ends
- Run details show what an active run is doing: the tool running now, the agent's latest thinking, recent steps and the time of the last event
- Run details show the reasoning effort the run was started with
- View Transcript in Browser exports a run's session to HTML, even while the run still holds it
- Resume Session list over saved Unharnessed sessions
- Set Default Model command, and model pickers limited to the models Unharnessed can use
- AI tools to start and follow runs from Raycast AI
