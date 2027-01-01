# Slack Status Change

## [Light and Dark Slack Icons] - {PR_MERGE_DATE}

- The Slack icon now uses a light or charcoal background to match the Raycast theme.

## [Multiple Workspaces] - 2026-12-13

- Connect additional Slack workspaces with **Manage Workspaces** (`⌘ + ⇧ + W`) and set, clear, or pause notifications in all of them at once
- Choose which workspaces get status updates; the choice is remembered
- If one workspace fails, the others are still updated and the failure names the workspace

## [Fix Stable Preset IDs] - 2026-10-02

- Use stable IDs for default presets so quicklinks survive storage resets
- Improve the error message when a linked preset is not found

## [Support pausing notifications] - 2024-12-17

- Presets can now pause notifications for the duration of that status. You will be asked to reconnect your Slack account to get the right permissions.

## [Improve AI prompt] - 2024-06-18

- Adjusted the AI prompt to improve chance of valid JSON response

## [Fix Slack icon] - 2024-04-26

- Make the Slack icon larger on the OAuth screen

## [Set Slack status from Raycast's root search] - 2024-02-23

- You can now create quicklinks from the `Set Status` command making it possible to set your favorite Slack status from
  Raycast's root search.

## [Use OAuth utils] - 2024-02-15

- Use new OAuth utils

## [OAuth + AI] - 2023-11-14

- The extension uses now OAuth for easier authentication. Personal access tokens are still supported via a non-required
  preference.
- New possibility to set status with AI. Simply type your status and hit `↵` and let the AI set your title, emoji, and
  duration to level up your Slack status game.
- General overhaul of the extension to adopt the latest features

## [Minor Tweaks] - 2021-11-04

Some small tweaks and improvements.

## [Initial Version] - 2021-10-23

Add "Set Status" command with README instructions.
