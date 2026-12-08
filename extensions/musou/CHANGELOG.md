# Musou Changelog

## [Search Keywords] - {PR_MERGE_DATE}

- Added high-intent Raycast Store search keywords at the extension root and across all eight commands to improve discovery for focus, blackout, OLED, dimming, clamshell, and video workflows.

## [Initial Version] - 2026-12-08

- Added **Control Musou** interactive command with live status inspection via `oledctl status inspect` and quick mode/blackout controls.
- Added no-view quick commands: **Toggle Work Focus**, **Black Out Screens**, **Toggle Pin Active Window**, **Enable Video Mode**, **Wake Screens**, **Send Agent Alert**, and **Open Musou Settings**.
- Uses native `musou://` URL automation and local `oledctl` execution with zero shell interpolation.
