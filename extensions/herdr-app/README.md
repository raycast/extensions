# Herdr App for Raycast

A Raycast extension for the native [Herdr App](https://herdr.dev/), using `herdr-app` for the window and `hc` for its terminals.

For the native Herdr desktop app. If you use Herdr TUI, install the separate [Herdr extension](https://github.com/raycast/extensions/tree/main/extensions/herdr).

## Features

- Search open spaces, tabs, terminals and agents; show them in the native app.
- Read and copy a terminal's visible screen.
- Send a message to a selected terminal, including remote terminals.
- Create named spaces and tabs with a shell, Claude Code, Codex, pi or omp.
- Split a selected pane right/down and toggle its zoom.
- See agent status in the menu bar, with a count of blocked, error and done agents.
- Browse **Revive Sessions**, resume a lost/interrupted session in the same terminal, change automatic recovery and remember eligible running sessions.

The dashboard refreshes every five seconds while open. Menu bar data refreshes on launch, through its Refresh action and, with Raycast Background Refresh enabled, once per minute. Terminal output refreshes on request.

## Setup

- macOS with [Raycast](https://www.raycast.com/). Supports Raycast v1 on macOS Sequoia; tested with Raycast 1.104.39.
- Herdr App and Herdr Core (`herdr-app` and `hc`). Keep the app window running for the dashboard. The Open Herdr App command can launch it.

Tested with `herdr-app 0.1.18` and `hc 0.1.23`.

Install [Herdr App](https://herdr.dev/) and finish its setup so that `herdr-app` and `hc` are available. Revive is an optional integration and is installed separately using its linked instructions below.

Binary discovery checks `PATH`, `~/.local/bin`, and Homebrew locations. If needed, set **Herdr App Binary** and **Herdr Core Binary** in Raycast's extension preferences. **Herdr App Home** selects an alternate `HERDR_APP_HOME`; **Herdr Core Session** must match that window's `HC_SESSION` (default: `default`). Inherited pane/socket targeting is cleared to avoid controlling an unrelated core.

New spaces use this Mac. New tabs use the explicitly selected space, including its remote machine; their folder field is a path on that machine. `~/` expands locally only for local spaces. Remote terminal addresses retain their machine prefix.

Messages are submitted with Enter: in a shell, that executes the text. Core's draft and blocked-agent checks remain enabled. The extension never retries a mutation automatically. After a timed-out send, read the terminal before sending again. A successful launch creates the terminal; it does not certify that the selected program started successfully.

## Revive Sessions

Requires the separately installed [Revive mod](https://github.com/dmazlum/herdr-revive). The extension runs that installation's `revive.mjs`; it does not bundle a second engine, install hooks or change shell files. Revive keeps managing recovery after reboot, even when Raycast is closed.

Open **Herdr App → Revive Sessions**, select **Revive Sessions** from the dashboard/menu bar, or use **Revive Session** on a local dashboard terminal. The screen shows the agent, session ID, terminal, folder, recovery state and automatic recovery setting. It refreshes on launch, on request and after actions.

- **Resume Session** is offered for remembered lost/interrupted/failed sessions. The installed engine rechecks the foreground process, folder, required configuration and transcript before resuming.
- **Turn On/Off Automatic Recovery** uses Revive's `auto` command for that remembered terminal.
- **Remember Session** uses `adopt` only when Revive identifies an eligible unrecorded running session. Other sessions display its reason when available.
- Records requiring a missing configuration or a refused folder show a note instead of Resume; inspect them in the native Revive dialog.

Discovery searches `<Herdr App Home>/mods/*/mod.json` for `title: "Revive"`, so renamed mod folders work too. If there are multiple copies, choose one using the **Revive Engine** preference (the absolute path to `revive.mjs`). **Node Binary** selects a Node.js 20+ interpreter if Node is absent from Raycast's PATH. Terminal operations use the configured **Herdr Core Binary** and **Herdr Core Session**.

Tested with Revive **0.14.2**. This integration follows Revive's current local-machine scope; remote sessions remain available through the main dashboard. Fork is not included in this first integration. Every mutation reloads the session first and rejects a stale selection if its agent/session changed. Engine errors are shown without retrying the action automatically.

## Limitations

The app's `ls` response includes child terminal addresses without their program/status metadata. Those children appear as `unknown` in the dashboard and can be focused, read and messaged; the menu bar counts agents whose metadata is available.

## License

MIT for the extension's code. The icon adapts Herdr's Apache-2.0 artwork; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for source attribution, modifications and the included upstream license.
