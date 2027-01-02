# Doorstopper Changelog

## [Fix Passwordless Mode Detection] - {PR_MERGE_DATE}

- Fixed Set up Passwordless Doorstopper showing the rule as installed when only an unrelated `NOPASSWD` sudoers rule exists. This hid the Install action and made Enable fail with "a password is required".
- If you wrote your own sudoers rule for `pmset`, run Set up Passwordless Doorstopper once to keep timers, the Low Battery Cutoff and disabling after a restart.

## [Fix Doorstopper Disabling Itself After a Clock Correction] - 2026-12-28

- Fixed Doorstopper disabling itself with "Mac restarted" when macOS corrected the system clock. Restarts are now detected with the boot session ID instead of the boot time.

## [Fix Menu Bar Icon Refresh] - 2026-12-16

- Fixed the menu bar icon not changing after choosing Enable or Disable from the menu. It used to update only at the next 1-minute check or the next time the menu was opened. This uses the Doorstopper Status command, which is enabled by default. If it is disabled, the icon updates as before.
- Fixed the icon briefly showing a closed door when opening the menu while Doorstopper is enabled. The menu bar now draws the last known status until the new one is read.

## [Widget Support] - 2026-12-11

- Add widget support

## [Fix Enable For in Menu Bar] - 2026-11-12

- Fixed Enable For in the menu bar failing with "Run Doorstopper Status Menu Bar once and keep it enabled in Raycast" even though the menu bar was running.

## [Timers, Auto-Off and Passwordless Mode] - 2026-11-05

- Added Enable Doorstopper for Duration, with 30 minute to 4 hour presets, typed durations like `45m`, `1h30` or `2.5h`, and recent durations in the menu bar.
- Added Set up Passwordless Doorstopper, which installs an optional sudoers rule that allows only `pmset -a disablesleep 0` and `pmset -a disablesleep 1`, so toggling no longer asks for a password or Touch ID.
- With the rule installed, the menu bar disables Doorstopper when a timer ends, when the battery drops to the Low Battery Cutoff (default 20%, on battery power only), or after the Mac restarts.
- The menu bar shows the time left on a timer, and Doorstopper Status shows it in its subtitle.
- Added a Default Duration preference for Toggle Doorstopper. It defaults to Indefinitely, so Toggle works as before.
- Without the rule, Enable, Disable and Toggle keep asking for Touch ID or your password as before.
- Updated `@raycast/api` to `^2.7.3`.

## [Fix Menu Bar Toast] - 2026-08-12

- Fixed a misleading failure toast after toggling Doorstopper when the optional menu bar command is disabled.

## [Touch ID Authentication] - 2026-07-23

- Added Touch ID authentication for changing Doorstopper settings when Touch ID is enabled for `sudo`

## [Update Raycast Dependencies] - 2026-07-22

- Updated `@raycast/api` from `^1.94.0` to `^1.104.9` and `@raycast/utils` from `^1.17.0` to `^2.2.7`.

## [Add Doorstopper] - 2025-03-21

Initial version
