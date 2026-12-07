# Unharnessed for Raycast

> Launch and watch long-running [Unharnessed](https://github.com/unharnessed-agent/Unharnessed) goals from Raycast.

Unharnessed is a coding agent harness built around a single tool, a persistent Python REPL. It is at its best on long work: goals that span many turns, autonomous runs checked by your own gate commands, and background commands that wake the session when they finish.

This extension makes Raycast the launcher and the monitor for that work. It is **not** another chat UI: the conversation stays in the Unharnessed terminal UI or VS Code panel. To chat with Unharnessed inside Raycast, the existing [Agent Client Protocol](https://www.raycast.com/Yukai/agent-client-protocol) extension can drive `unharnessed --mode acp` directly.

> [!WARNING]
> Unharnessed never asks before running a command. The model's code runs with your user permissions. Runs execute directly on your machine: the extension only starts them inside the project roots you allow, and asks for confirmation before each one. Only allow folders you are ready to let an agent change.

## Status

Version 1 is implemented and builds, lints and type-checks. It has not yet been run against a real Unharnessed binary, nor on Raycast for Windows.

## Commands

| Command | Raycast mode | Platforms | What it does |
| --- | --- | --- | --- |
| Start Goal | form | macOS, Windows | Pick a project folder and an objective, then spawn a detached `unharnessed -p --goal "…" --mode json` run |
| Unharnessed Runs | list | macOS, Windows | Running and finished runs from every project, plus sessions running outside Raycast; filter by status or project; kill, open log, resume |
| Runs in Menu Bar | menu bar | macOS only | The same runs at a glance: a blue dot and the project and duration while a run works, an orange dot for a run that stopped short; notifications when a run ends |
| Resume Session | list | macOS, Windows | Saved sessions from `~/.unharnessed/sessions`, opened with `unharnessed -r <id>` in the terminal or in VS Code |
| Autonomous Run | form | macOS, Windows | Objective plus gate commands (`cargo test`, `npm run lint`) and limits, run with `--autonomous` |
| Quick Ask | form + detail | macOS, Windows | One-shot `-p` question in a chosen folder (lowest priority) |
| Set Default Model | list | macOS, Windows | Choose the model runs use when none is picked, from the models of the providers you are logged in to |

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
│ Runs / Menu Bar      │─ read ─▶ │ runs/<id>/stderr.log         │        └──────────────────────────┘
│ Resume Session       │─ read ─▶ ~/.unharnessed/sessions ──── open ──▶ Terminal or VS Code
└──────────────────────┘
```

- **Every run is detached.** Raycast stops a command's process when its window closes, so the extension never owns a run. It starts a small supervisor (`assets/supervisor.js`, run by Raycast's own Node runtime) and returns.
- **One folder per run.** The extension writes `meta.json` once. The supervisor is the only writer of the other files: it keeps `events.jsonl` without the streaming deltas, folds the event stream into `state.json` (session id, goal state, tokens, cost, last message), writes a heartbeat every 5 seconds and records the exit code. Every `state.json` write is atomic.
- **Status comes from the events, not the exit code.** Unharnessed exits 0 in JSON mode even when a goal ends blocked, out of budget or in error, so a goal run's verdict is its last `goal_update`. An autonomous run reports its gates only through its exit code and stderr. A run whose heartbeat stops without an exit record is shown as lost.
- **Fallback.** If Raycast's runtime is not a standalone Node binary, Unharnessed is started directly with its output redirected to the run folder; the exit code is then unknown.
- **Your shell environment.** On macOS, runs get your login shell's environment, so `uv`, `git`, `npm` or `cargo` are found as in your terminal.
- **Runs started elsewhere.** A session that Unharnessed is running outside Raycast (from a terminal, for example) shows under Running Elsewhere. It is found through Unharnessed's session leases, which stay behind after a process exits, so a lease only counts when its process is alive and has the start time the lease recorded. Its objective and tokens come from the session file. The extension did not start it, so it cannot stop it.
- **Models.** The forms and Set Default Model list only the models `unharnessed model list` reports, that is the models of the providers you are logged in to. The default model is kept in the extension's local storage, since Raycast preferences can only offer fixed lists. Display names and prices come from the model catalog Unharnessed caches in `~/.unharnessed/models`; a model missing from it shows its id.
- **Budget.** Every goal gets a token budget (`--goal-token-budget`), 2,000,000 by default.
- **Handoff.** Conversations open with `unharnessed --model <model> -r <session file>` in your terminal, with the model the session last answered with (without `--model`, Unharnessed would resume on its default model), or the project opens in VS Code.
- **Menu bar.** It refreshes every 30 seconds. A run that ended blocked, out of budget, in error, failed or lost in the last 24 hours keeps the orange dot until you open it or the Unharnessed Runs list; what you have opened is kept in the extension's local storage. Runs that already ended when the menu bar first loads are taken as seen.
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

- Raycast for macOS or Windows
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
| Terminal app for handoff | Ghostty on macOS (iTerm2, Terminal), Windows Terminal on Windows (PowerShell) |
| Sessions folder | `~/.unharnessed/sessions` |

## Development

```bash
npm install
npm run dev
```

Checks: `npm run build`, `npm run lint` and `npm run type-check`.

## License

MIT
