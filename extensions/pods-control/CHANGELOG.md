# Pods Control Changelog

## [New Pods Status widget icons and clearer status subtitle] - {PR_MERGE_DATE}

- Give Listening Mode and Conversation Awareness their own icons in the Pods Status widget
- Show On or Off next to CA (Conversation Awareness) in the Refresh Pods Status subtitle
- Fix the Pods Status widget showing Not connected when the connected device isn't the audio output. It now shows the listening mode, with Conversation Awareness as Unavailable

## [Add Pods Status widget] - 2026-12-13

- Add the Pods Status widget, which shows the name, listening mode, and Conversation Awareness of the connected device in Root Search. Click a row to cycle the listening mode or toggle Conversation Awareness
- Rename Pods Status to Refresh Pods Status. Its hotkey and aliases keep working

## [Fix Pods Status when Conversation Awareness is missing] - 2026-12-02

- Pods Status reports the listening mode it could read when the device does not support Conversation Awareness and doesn't show an error

## [Initial Version] - 2026-11-06

- Control AirPods and Beats listening modes (Off, Transparency, Adaptive, Noise Cancellation) and Conversation Awareness from Raycast commands, backed by the [pods-control CLI](https://github.com/raulgg/pods-control) 0.5.0 or later
- Cycle through the listening modes you select, skipping modes the connected device does not support
- Toggle Conversation Awareness
- Show the current listening mode and Conversation Awareness state in command subtitles, confirmed by macOS
- Read status with Pods Status, including background updates about once a minute
- Confirm each change with a toast, or a HUD when the Raycast window is closed
- Install, update, or repair the CLI from Raycast with the Manage CLI command, including Homebrew installation with one action
