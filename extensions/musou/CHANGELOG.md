# Musou Changelog

## [Live Dashboard, Per-Display Toggles & Follow the Mouse] - {PR_MERGE_DATE}

- Added **Follow the Mouse** top-level quick command (`musou://follow-mouse`) so Raycast root search stays uncluttered while giving instant access to click/hover window spotlighting.
- Upgraded **Control Musou** into a live-state dashboard powered by fast local `oledctl status --json` (`<15ms`, with automatic fallback for older Musou versions):
  - **Modes** section with active mode badge and live Rested today counter.
  - **Your Displays** section dynamically listing up to four connected displays with one-click cover/exclude toggles (`toggle-display-1..4`).
  - **Quick Actions** including `Black Out Screens`, `Wake Screens`, `Pin Active Window`, `Only the Video`, `Toggle Rest Browser Bars`, and `Open Settings`.
  - **Visuals & Pause** controls for shade (`Pure Black`, `Dim 75%`, `Dim 50%`), wake shaders (`Solar Eclipse`, `Black Hole`, `Instant`, `Fade`, `Dissolve`, `Burn`, `Snap`, `Fluid`, `Aperture`), and pause timers (`15 min`, `1 hr`, `Until Tomorrow`, `Resume`).
- Updated compatibility notes for Apple-notarized **Musou 1.4.2+** under Ilveri LLC.

## [Search Keywords] - 2026-12-08

- Added high-intent Raycast Store search keywords at the extension root and across all eight commands to improve discovery for focus, blackout, OLED, dimming, clamshell, and video workflows.

## [Initial Version] - 2026-12-08

- Added **Control Musou** interactive command with live status inspection via `oledctl status inspect` and quick mode/blackout controls.
- Added no-view quick commands: **Toggle Work Focus**, **Black Out Screens**, **Toggle Pin Active Window**, **Enable Video Mode**, **Wake Screens**, **Send Agent Alert**, and **Open Musou Settings**.
- Uses native `musou://` URL automation and local `oledctl` execution with zero shell interpolation.
