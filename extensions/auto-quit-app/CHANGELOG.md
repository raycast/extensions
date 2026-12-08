# Auto Quit App Changelog

## [Fix Disable Auto Quit Sync] - {PR_MERGE_DATE}

- Re-check the cached Auto Quit list before quitting each app so disabling Auto Quit for an app takes effect immediately even if a background sweep is in flight
- Refresh the menu bar command after toggling an app when enabled, and match apps safely when `bundleId` is missing

## [Increase Interval] - 2024-10-01

- Increase the minimum detection interval
- Refactor to simplify code logic

## [Added More Time] - 2024-07-18

- Added more time options

## [Bug Fix] - 2024-06-20

- Fix the bug that accidentally quit the safari web app

## [Optimise Command] - 2024-06-11

- Optimise the execution speed of the auto-quit application command
- Fix the bug of not being able to quit the app automatically

## [Fix Bug] - 2024-06-11

- Fix the bug of not being able to quit the app automatically

## [Fix Crash] - 2024-02-05

- Fix potential crash issues

## [Support More Apps] - 2023-05-15

- Now you can set any app to quit automatically
- Now you can set the time interval for the extension refresh

## [Initial Version] - 2022-12-05

- Automatically quit the application after all windows are closed
