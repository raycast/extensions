# Clamshell for Raycast

Control [Clamshell](https://clamshell.dev/) from Raycast to keep your Apple Silicon MacBook awake with the lid closed, no external display, and no admin rights, so Claude Code, Codex, builds, downloads, and SSH sessions keep running. Normal lid sleep returns on disarm or quit.

## Commands

- **Arm Clamshell**: Keeps your MacBook awake with the lid closed until you disarm, opening Clamshell if it is not running.
- **Disarm Clamshell**: Returns normal lid sleep.
- **Toggle Clamshell**: Arms when disarmed, or disarms when armed or paused.
- **Clamshell Status**: Shows armed, paused (waiting for external displays to disconnect), disarmed, or not running.

## What You Need

Install Clamshell 2.1 or later (macOS 14 or later) from [clamshell.dev](https://clamshell.dev/), with `brew install --cask clamshell`, or from [Setapp](https://setapp.com/apps/clamshell). All three editions work; older versions receive requests without showing a result. Clamshell is free for 7 days with no card, then $9.99 once for one Mac ($19.99 for up to 3). Setapp members already have it.

## If Clamshell Refuses to Arm

Each command waits for Clamshell's answer. If Clamshell refuses to arm, the extension shows why: trial ended, Mac too hot, on battery with a module set not to arm on battery, or a module refused.

## Privacy

This extension sends no data anywhere and is MIT licensed.
