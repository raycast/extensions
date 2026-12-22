# Lidnight for Raycast

See how much of your AI coding limits is left, and keep your Mac awake until your AI tasks finish.

## Commands

- **View AI Limits**: Reads `~/.lidnight/status.json` to display remaining quota percentages, reset times, and stale indicators for Claude, Codex, Antigravity, and Kiro.
- **Start Keep Awake**: Starts Lidnight keep-awake for **30 minutes**, **1 hour**, or **until AI tasks finish** via `lidnight://start`.
- **Stop Keep Awake**: Stops Lidnight keep-awake via `lidnight://stop`.
- **AI Limits Menu Bar**: Shows your lowest remaining AI limit in a single menu bar item with quick keep-awake actions.

## Requirements

- [Lidnight](https://lidnight.app/en/?from=raycast) installed on macOS.
- Lidnight is a separate Mac app. Keeping the Mac awake with the lid closed is part of the paid Pro version, which has a free trial.
- If Lidnight is not installed yet, each command explains what Lidnight does and provides a direct download button.

## Privacy

This extension reads only your local `~/.lidnight/status.json` file and opens local `lidnight://` URLs. No analytics, telemetry, or external API calls are made.
