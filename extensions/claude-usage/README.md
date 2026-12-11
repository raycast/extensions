# Claude Usage

See your Claude plan's usage limits as widgets in Root Search.

| Widget | Shows |
| --- | --- |
| **Claude Usage** | Your 5-hour and 7-day limits, plus any model-specific 7-day limits your plan has (such as **7-Day Fable**), with time until each resets. With only one limit the card shows a big number with its ring beside it. Rings are grey, turning orange at 75% and red at 90%. |
| **Claude Weekly Breakdown** | How much of your 7-day limit went to Claude Code, chats and Cowork. |

## Requirements

[Claude Code](https://claude.com/claude-code) installed and signed in with your Claude account (run `claude` once). The widgets use Claude Code's sign-in; there's nothing to set up in Raycast.

## Adding the widgets

Open Raycast, run **Manage Widgets**, and add **Claude Usage** and **Claude Weekly Breakdown**. Resize a card with ⌘ + and ⌘ −.

## How it gets your usage

The extension never reads your credentials. Claude Code saves its latest usage reading in `~/.claude.json`, and the widgets show that. When it's more than 5 minutes old, they ask Claude Code to refresh it by running `claude -p /usage`, which makes no model request and costs nothing.

Limits are named from Claude's response, so new models appear without an update.

## Refreshing

- Opening Root Search refreshes the cards straight away, showing the last numbers until new ones arrive.
- While Root Search stays open, they check every 60 seconds.
- While Raycast is hidden, they refresh every 30 minutes.
- If a refresh doesn't go through, the last numbers stay on the card, faded, with their time in the tooltip.
