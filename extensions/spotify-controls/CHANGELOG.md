# Spotify Controls Changelog

## [Light and Dark Playback Icons] - {PR_MERGE_DATE}

- The green Spotify mark appears on a white or black tile to match the Raycast theme.

## [Fix] - 2026-10-09

- Fix "Previous Track" requiring multiple presses: check the player position and run the command twice when the current track has been playing for more than 3 seconds.

## [New command] - 2026-02-24

- Added a menubar command to display the current song.

## [Routine Maintenance] - 2025-03-20

- Migrate to `@raycast/api@1.94.0`
- Use ESLint 9 flag config
- Bump all dependencies to the latest

## [Enhancement] - 2025-01-19

Allow the user to dynamically enter the steps when increasing or decreasing the volume.

## [Enhancement] - 2024-05-06

Add Mute Volume command.

## [Enhancement] - 2024-04-19

Show current track in HUD instead of alert.

## [Fix] - 2023-08-02

- Added better error handling by making sure that Spotify is installed for the majority of the Spotify Controls commands. If not installed, a HUD is shown.

## [New command] - 2023-05-26

Add Backward To The Beginning command.

## [Enhancement] - 2023-02-09

Select the steps for increasing and decreasing the volume.

## [New command] - 2023-02-01

Add Toggle Private Session command.

## [New commands] - 2022-05-02

Add Decrease Volume and Increase Volume commands.

## [Fix] - 2022-02-07

Fixed shuffle and repeat commands on Spotify Controls.

## [New commands] - 2022-02-04

Adds Toggle Repeat and Shuffle mode.

## [New commands] - 2021-10-17

Adds currently playing and copy URL commands.

## [Add Extension] - 2021-10-11

Add Spotify Controls extension

## [Add new command preferences] - 2022-06-14

Add command preferences for enabling Next Track / Previous track HUD.
