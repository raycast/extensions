# Lidnight for Raycast

See how much of your AI coding limits is left, and keep your Mac awake until your AI tasks finish.

## Commands

- **View AI Limits**: Reads `~/.lidnight/status.json` to display remaining quota percentages, reset times, and stale indicators for Claude, Codex, Antigravity, and Kiro.
- **Start Keep Awake**: Starts Lidnight keep-awake for **30 minutes**, **1 hour**, or **until AI tasks finish** via `lidnight://start`.
- **Stop Keep Awake**: Stops Lidnight keep-awake via `lidnight://stop`.
- **AI Limits Menu Bar**: Shows your lowest remaining AI limit in a single menu bar item with quick keep-awake actions.

## Requirements

- [Lidnight](https://lidnight.app/en/?from=raycast) installed on macOS (separate Mac app).
- **Free vs. Pro**: Viewing AI limits and keeping your Mac awake with the lid open (including AI Auto mode) are free. Keeping your Mac awake with the lid closed or on battery is part of Lidnight Pro, which includes a free Pro trial and is a one-time purchase with no subscription. See current pricing and details at [lidnight.app/en/buy](https://lidnight.app/en/buy/).
- If Lidnight is not installed yet, each command explains what Lidnight does and provides a direct download button.

## Privacy

This extension reads only your local `~/.lidnight/status.json` file and opens local `lidnight://` URLs. No analytics, telemetry, or external API calls are made.
