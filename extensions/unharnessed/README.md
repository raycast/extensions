# Unharnessed for Raycast

> Launch and watch long-running [Unharnessed](https://github.com/unharnessed-agent/Unharnessed) goals from Raycast.

Unharnessed is a coding agent harness built around a single tool, a persistent Python REPL. It is at its best on long work: goals that span many turns, autonomous runs checked by your own gate commands, and background commands that wake the session when they finish.

This extension makes Raycast the launcher and the monitor for that work. It is **not** another chat UI: the conversation stays in the Unharnessed terminal UI or VS Code panel. To chat with Unharnessed inside Raycast, the existing [Agent Client Protocol](https://www.raycast.com/Yukai/agent-client-protocol) extension can drive `unharnessed --mode acp` directly.

> [!WARNING]
> Unharnessed never asks before running a command. The model's code runs with your user permissions. Runs execute directly on your machine: the extension only starts them inside the project roots you allow, and asks for confirmation before each one. Only allow folders you are ready to let an agent change.

## Status

The extension is in use on macOS with Unharnessed 0.0.10. It has not yet been run on Raycast for Windows.

## Commands

| Command | Raycast mode | Platforms | What it does |
| --- | --- | --- | --- |
| Start Goal | form | macOS, Windows | Pick a project folder and an objective, then spawn a detached `unharnessed -p --goal "…" --mode json` run |
| Unharnessed Runs | list | macOS, Windows | Running and finished runs from every project, plus sessions running outside Raycast; filter by status or project; kill, open log, resume in the terminal or continue in the background |
| Runs in Menu Bar | menu bar | macOS only | The same runs at a glance: a blue dot and the project and duration while a run works, an orange dot for a run that stopped short; notifications when a run ends |
| Resume Session | list | macOS, Windows | Saved sessions from `~/.unharnessed/sessions`, opened with `unharnessed -r <id>` in the terminal or in your editor, or continued in the background |
| Autonomous Run | form | macOS, Windows | Objective plus gate commands (`cargo test`, `npm run lint`) and limits, run with `--autonomous` |
| Quick Ask | form + detail | macOS, Windows | One-shot `-p` question in a chosen folder (lowest priority) |
| Set Default Model | list | macOS, Windows | Choose the model runs use when none is picked, from the models of the providers you are logged in to |

## Widgets

Widgets put the runs in Raycast's Root Search, above the results, so they are there each time Raycast opens. Add them with **Manage Widgets** (they need Raycast 2.16 or later). While a card is on screen it updates live; while Raycast is hidden, Raycast refreshes it at the interval below.

| Widget | Template | Refresh | What it shows |
| --- | --- | --- | --- |
| Unharnessed Runs | list (rows or tiles) | 5m | Runs working now and sessions running outside Raycast, then the runs that stopped short in the last day, then the latest ones, each with its status, project, duration or age, and tokens |
| Current Run | list (rows) | 5m | One run working now (the newest by default, from Raycast or outside it): its objective, project and elapsed time, the tool it is running and how many others are running, its tokens against the goal budget and its cost, then its model and reasoning effort; a run that ended in the last 12 hours stays with its final time and status |
| Goal Budgets | gauges (rings or dials) | 5m | How much of its token budget each running goal used, green, then yellow from 75% and red from 90%, the closest to its budget first; goals that ended in the last day follow, faded |
| Usage Today | stats | 30m | Today's cost and tokens across every Unharnessed session, what is running, and how many of today's runs completed; with a daily cost budget, the cost fills a ring toward it |
| Usage Trends | charts | 1h | Cost, tokens and sessions per day over 14 days, with the average active day as a dashed line, and tokens per hour over the last 24 hours |

- **Actions.** Enter on a run opens its details in the Unharnessed Runs command. Its action panel continues or resumes it, opens its transcript or project, or stops it, as in the list; Continue Run opens its form in the Unharnessed Runs command, since a widget can't show a form. Enter on a session running outside Raycast, which has no details view, opens the list with that session selected; its project opens from the action panel. The card's own actions open the list, Start Goal, Autonomous Run and Resume Session.
- **Usage comes from the session files.** Every assistant message Unharnessed saves records its tokens and cost, so the usage widgets count every session, started from Raycast or not. Tokens are input plus output, the count goal budgets are charged with. Session files only grow, so each is read once: the extension keeps, in its cache, how far each file was read and its usage per hour, and later refreshes only read what was appended.
- **Preferences.** Unharnessed Runs has a Layout (rows or tiles); Current Run a Run Shown (newest or oldest, when several are working) and an optional Project, so the card only follows the runs of one project folder; Goal Budgets a Gauge Style (rings or dials); and Usage Today an optional Daily Cost Budget in US dollars. Set them in Manage Widgets or with **Configure Widget** in a card's action panel.

## AI tools

Raycast AI can start and follow runs through these tools, for example *"@unharnessed start a goal in radarr-raycast: migrate the tests to vitest"* or *"@unharnessed where is my goal on Klef?"*.

| Tool | What it does | Confirmation |
| --- | --- | --- |
| `start-goal` | Starts a detached goal in an allowed project folder and returns the run id | Required |
| `start-autonomous-run` | Same, with gate commands and limits (`--autonomous`) | Required |
| `list-runs` | Lists running and finished runs with their goal state | None (read-only) |
| `get-run-status` | Returns one run's state, tokens used and last message or block reason | None (read-only) |
| `list-sessions` | Lists recent sessions, optionally filtered by project | None (read-only) |

- Every tool that starts a run asks for confirmation, showing the folder, objective and model. Since Unharnessed never asks before running a command, this is the only gate.
- Tools return at once: they spawn the run detached and hand back its id, without waiting for it to finish.
- The project-root allow-list applies to tools as it does to the forms.

## How it works

```text
Raycast extension                  Run folder (Raycast support dir)       Detached process tree
┌──────────────────────┐  start   ┌──────────────────────────────┐        ┌──────────────────────────┐
│ Start Goal / Auto /  │────────▶ │ runs/<id>/meta.json          │ spawn  │ supervisor.js (Node)     │
│ Quick Ask / AI tools │          │ runs/<id>/state.json      ◀──┼────────│  └─ unharnessed -p       │
│                      │          │ runs/<id>/events.jsonl       │ writes │     --mode json          │
│ Runs / Menu Bar /    │─ read ─▶ │ runs/<id>/stderr.log         │        └──────────────────────────┘
│ Widgets / Resume     │─ read ─▶ ~/.unharnessed/sessions ──── open ──▶ Terminal or editor
└──────────────────────┘
```

- **Every run is detached.** Raycast stops a command's process when its window closes, so the extension never owns a run. It starts a small supervisor (`assets/supervisor.js`, run by Raycast's own Node runtime) and returns.
- **One folder per run.** The extension writes `meta.json` once. The supervisor is the only writer of the other files: it keeps `events.jsonl` without the streaming deltas, folds the event stream into `state.json` (session id, goal state, tokens, cost, last message), writes a heartbeat every 5 seconds and records the exit code. Every `state.json` write is atomic.
- **Status comes from the events, not the exit code.** Unharnessed exits 0 in JSON mode even when a goal ends blocked, out of budget or in error, so a goal run's verdict is its last `goal_update`. An autonomous run reports its gates only through its exit code and stderr. A run whose heartbeat stops without an exit record is shown as lost. A goal run that stopped short (blocked, out of budget, in error, failed, stopped or lost) is shown as complete when the same goal was completed afterwards in its session, for example after resuming it in a terminal; its details say so. The session's goal state is read again only when its file changes.
- **Fallback.** If Raycast's runtime is not a standalone Node binary, Unharnessed is started directly with its output redirected to the run folder; the exit code is then unknown.
- **Your shell environment.** On macOS, runs get your login shell's environment, so `uv`, `git`, `npm` or `cargo` are found as in your terminal.
- **Runs started elsewhere.** A session that Unharnessed is running outside Raycast (from a terminal, for example) shows under Running Elsewhere. It is found through Unharnessed's session leases, which stay behind after a process exits, so a lease only counts when its process is alive and has the start time the lease recorded. Its objective and tokens come from the session file. The extension did not start it, so it cannot stop it.
- **Models.** The forms and Set Default Model list only the models `unharnessed model list` reports, that is the models of the providers you are logged in to. The default model is kept in the extension's local storage, since Raycast preferences can only offer fixed lists. Display names and prices come from the model catalog Unharnessed caches in `~/.unharnessed/models`; a model missing from it shows its id.
- **Budget.** Every goal gets a token budget (`--goal-token-budget`), 2,000,000 by default.
- **Handoff.** Conversations open with `unharnessed --model <model> -r <session file>` in your terminal, with the model the session last answered with (without `--model`, Unharnessed would resume on its default model), or the project opens in your editor (the Editor preference, VS Code when it is empty).
- **Continuing a run.** Continue Run, on a run that stopped, and Continue in Background, on a saved session that no process holds, start a new run over the same session: `unharnessed -p --mode json --model <model> -r <session file> -- <messages>`, under the supervisor like any run, after a confirmation. What it sends depends on the goal's last state in the session file:

  | Goal state | Messages sent |
  | --- | --- |
  | Blocked | Your answer (required), then `/goal resume` |
  | Paused | An optional note, then `/goal resume` |
  | Error or budget limited | An optional note, then `/goal --budget <N> <objective>`: `/goal resume` cannot revive these, so the goal starts again in the same session with its history. After an error, the budget defaults to what the goal had left; after its budget ran out, to the same budget again |
  | Active (its process was stopped, lost or failed) | `Continue.` or your message |
  | None | Your message, as a follow-up question |

  An autonomous run continues with the same gates and limits, which count from zero again. The new run records the one it continues, and the stopped run records its continuation (`continued.json`), so it no longer needs attention and cannot be continued twice.
- **Auto-Continue.** Off by default. With the preference on and Runs in Menu Bar enabled, each refresh of the menu bar continues the goals that ended in error or were lost in the last 24 hours, as Continue Run would with its defaults, and sends a notification. It waits at least 5 minutes after the run ended, or the wait the provider asked for in its error plus 30 seconds, and stops after two automatic continuations in a row. A goal that is blocked, paused, out of budget or complete, and a run you stopped, always waits for you.
- **Quota wait.** When a provider rejects a request for a usage limit and says when it resets, Unharnessed can park the session until then and resume it on its own. In `-p` mode it only waits as long as `--background-wait-ms`, 10 minutes by default, so a longer reset ended the goal in error. Goal and autonomous runs, and continuations, now pass the Quota Wait preference (5 hours by default, at most 24). The same limit bounds how long a run waits for background commands it left running.
- **Menu bar.** It refreshes every minute. A run that ended blocked, out of budget, in error, failed or lost in the last 24 hours keeps the orange dot until you open it or the Unharnessed Runs list; what you have opened is kept in the extension's local storage. Runs that already ended when the menu bar first loads are taken as seen. Sessions an Unharnessed process outside Raycast is running, in a terminal for example, are listed under Running Elsewhere and counted in the title; turn off the Runs Outside Raycast preference of the command to keep the menu bar to runs started from Raycast.
- **Stopping a run** sends SIGTERM to the run's process group and to the groups of the processes still running under it, since the agent starts background jobs in groups of their own.

## Platforms

The extension targets macOS and Windows. Raycast for Windows has no menu bar commands, so on Windows runs are followed from the Unharnessed Runs list.

| | macOS | Windows |
| --- | --- | --- |
| `unharnessed` binary | `~/.local/bin/unharnessed` | `%LOCALAPPDATA%\unharnessed\current\unharnessed.exe` |
| Sessions | `~/.unharnessed/sessions` | `%USERPROFILE%\.unharnessed\sessions` |
| Default project root | `~/Developer` | `%USERPROFILE%\Developer` |
| Default terminal | Ghostty | Windows Terminal |
| Run monitor | menu bar and list | list |
| Autonomous gates | run through `bash` | need `bash` on `PATH` (Git Bash) |

## Requirements

- Raycast for macOS or Windows (2.16 or later for the widgets)
- [Unharnessed](https://github.com/unharnessed-agent/Unharnessed#install) installed
- [uv](https://docs.astral.sh/uv/), which Unharnessed needs to build its Python kernel
- A provider configured in Unharnessed (subscription sign-in or API key)

## Preferences

| Preference | Default |
| --- | --- |
| Path to the `unharnessed` binary | see [Platforms](#platforms) |
| Project roots the extension may start runs in, separated by commas or semicolons (e.g. `~/Developer, ~/Work`) | `~/Developer` (`%USERPROFILE%\Developer` on Windows) |
| Default reasoning effort | Unharnessed's own default |
| Goal token budget | 2,000,000 tokens |
| Quota wait: hours a goal or autonomous run may wait for a provider's usage limit to reset (`--background-wait-ms`); 0 keeps Unharnessed's 10 minutes | 5 hours |
| Auto-Continue goals that ended in error or were lost (needs Runs in Menu Bar) | Off |
| Runs in Menu Bar: show runs started outside Raycast | On |
| Editor that opens a project folder (any app, such as VS Code, Cursor or Zed) | VS Code |
| Terminal app for handoff | Ghostty on macOS (iTerm2, Terminal), Windows Terminal on Windows (PowerShell) |
| Sessions folder | `~/.unharnessed/sessions` |

## License

MIT
