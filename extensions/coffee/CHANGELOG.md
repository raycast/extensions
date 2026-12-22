# Coffee Changelog

## [Display sleep when locked] - {PR_MERGE_DATE}

- Add **Allow display sleep when locked** (macOS), which lets the display sleep while the screen is locked, after the delay set in System Settings > Lock Screen. It's also in the menu bar's **Options for Future Sessions**.

## [Battery Limit and start on power adapter] - 2026-12-22

- Add the **Battery Limit** preference (macOS). Coffee stops its session when the battery falls below the chosen level and doesn't start one below it ([#16504](https://github.com/raycast/extensions/issues/16504)).
- Add **Ignore Battery Limit on power adapter**, so the limit doesn't apply while the power adapter is connected.
- Add **Start caffeination when power adapter is connected**, which starts an indefinite session when you plug in your Mac and Coffee is off.

## [Sleep options in the menu bar] - 2026-12-17

- Choose whether future Coffee sessions prevent display, system, or disk sleep or allow the screen saver directly from the menu bar.

## [Show Sleep Blockers and Caffeination Status widget] - 2026-12-14

- Added a **Show Sleep Blockers** command for macOS. It lists every process that keeps your Mac or its display awake, with the reason, how long it lasts and, for `caffeinate`, what started it. You can stop a `caffeinate` process or quit the app from the list. The menu bar's **External caffeination** row and the Caffeination Status widget's action panel open it.
- Added a **Caffeination Status** widget for Root Search, which requires Raycast 2.16 or later. It shows whether Coffee is keeping your computer awake and until when, whether only an external `caffeinate` process is, or neither. Press Enter on the card to start or stop Coffee's caffeination; its action panel also has Caffeinate for, Caffeinate Until and Schedule Caffeination. The widget's **Style** setting can add a live countdown.
- On macOS, the menu bar and Caffeinate Status now show the right time left for a session with a duration after the clock changes while it runs.

## [Start one session at a time on Windows] - 2026-12-03

- On Windows, when two sessions started at the same moment, for example a schedule and "Start caffeination when Raycast starts", both could keep the PC awake. Once either ended, Coffee showed nothing running, so the menu bar couldn't stop the other. Coffee now starts one session at a time, and the later one replaces the earlier one ([#34019](https://github.com/raycast/extensions/issues/34019)).

## [Caffeinate Until and schedules end on time] - 2026-12-03

- Caffeinate Until and schedules now end at their end time. Coffee turned the end time into a duration before it stopped the running session and started the new one, so they ended late by however long that took ([#34020](https://github.com/raycast/extensions/issues/34020)).
- On Windows, they also end at their end time when the clock changes while they run.

## [End timed sessions on time after the Mac sleeps] - 2026-12-03

- On macOS, sessions with a time limit ran past their end by however long the Mac slept, because `caffeinate`'s timer doesn't count time asleep: Caffeinate For, Caffeinate Until, the menu bar's durations, schedules, and AI requests with a duration or end time. Coffee now stops its session the first time it checks after the end, and the menu bar and Caffeinate Status check about once a minute ([#34023](https://github.com/raycast/extensions/issues/34023)).

## [Keep a schedule extended as it ends] - 2026-12-03

- Extending today's schedule just as it ended could stop the extended session and restore the old end time. Coffee now stops only the ended schedule's session and no longer saves over a schedule changed meanwhile ([#34021](https://github.com/raycast/extensions/issues/34021)).

## [Pause today's schedule before it starts] - 2026-12-03

- In Schedule Caffeination, pausing today's schedule before its start time said it was paused but didn't save the pause, so the schedule still started on time. The pause is now saved and lasts until you resume the schedule ([#34026](https://github.com/raycast/extensions/issues/34026)).

## [Decaffeinate only stops Coffee's worker on Windows] - 2026-12-03

- On Windows, Decaffeinate now checks and stops Coffee's keep-awake worker through the same process handle, so it can't end another program that reused the worker's process ID ([#34025](https://github.com/raycast/extensions/issues/34025)).

## [Caffeinate Until stays open when the picked time has passed] - 2026-12-03

- Caffeinate Until no longer closes when the time you picked has passed by the time you submit it; it shows "Selected time is in the past" and stays open so you can pick another time ([#34018](https://github.com/raycast/extensions/issues/34018)).

## [Show sessions ended outside Coffee as stopped on Windows] - 2026-12-03

- On Windows, a session ended outside Coffee, for example from Task Manager, could still show as running while another program had Coffee's keep-awake process open, and Decaffeinate failed with "failed to terminate caffeination worker". Coffee now shows the session as stopped, and Decaffeinate works ([#34022](https://github.com/raycast/extensions/issues/34022)).

## [Let the display sleep in sessions with a time limit] - 2026-12-03

- On macOS, sessions with a time limit kept the display awake until they ended, even with **Prevent display sleep** off: Caffeinate For, Caffeinate Until, the menu bar's durations, schedules, and AI requests with a duration or end time. With that option off, Coffee now lets the display turn off after the delay set in System Settings > Lock Screen, and no longer turns on a display that's off when one of these sessions starts.
- With **Prevent system sleep** also off, your Mac can now sleep during these sessions, except on AC power when **Prevent system sleep on AC power** is on. With every option off, they keep only the system awake, which is what `caffeinate` does by default.

## [AI replies say when Coffee isn't keeping your computer awake] - 2026-12-03

- Coffee's AI tools always said your computer would stay awake, even when Coffee's session wasn't keeping it awake, for example when you asked Coffee to keep your Mac awake with only **Prevent disk sleep** on. They now say when it isn't, and why ([#34017](https://github.com/raycast/extensions/issues/34017)).
- On Windows, they say so whenever **Prevent system sleep** is off, because keeping only the display on doesn't stop Windows from sleeping.
- When you ask whether Coffee is keeping your computer awake, the answer now follows the options its session started with, even if you've changed them since.

## [Keep schedule changes made as it starts] - 2026-12-03

- Deleting, editing or pausing today's schedule just as it started could leave its session running and bring the old schedule back. Coffee now checks the schedule again before and after starting it. If it changed meanwhile, Coffee stops the session instead of saving the old schedule back, and a schedule deleted just before its start no longer replaces a session you started yourself ([#34024](https://github.com/raycast/extensions/issues/34024)).
- Deleting a schedule in Schedule Caffeination right after it starts now stops its session, even before the list shows it as running.

## [Allow the screen saver while the display stays awake] - 2026-11-30

- Add the **Allow screen saver** preference. On macOS, **Prevent display sleep** also kept the screen saver from starting. With this option, Coffee keeps the display awake and starts the screen saver after the Lock Screen delay, following macOS's default rules, for example waiting while another app keeps the display awake during video playback or a call. Your Mac still locks if it requires a password after the screen saver begins.
- Coffee no longer loses track of its own session when macOS briefly can't list running processes.
- If Coffee can't check its state right after you start or stop it, the start or stop now stands, and a paused schedule stays paused.

## [Keep preventing disk sleep in sessions without a time limit] - 2026-11-30

- On macOS, **Prevent disk sleep** stopped working 5 seconds into sessions without a time limit, such as Caffeinate, Toggle Caffeinate, Caffeinate While, the menu bar's Indefinitely, and caffeination when Raycast starts. It now lasts for the whole session. If one was already running when you updated, start it again to apply the fix.
- With any of the sleep options on, these sessions no longer turn on a display that's already off when they start, for example when Raycast starts while you're away. **Prevent display sleep** still keeps the display awake once it's on.

## [Menu bar error messages no longer break the menu] - 2026-11-17

- When the menu bar command was loaded in the background, a failed or blocked Decaffeinate tried to show a toast, which Raycast refuses there, and the menu turned into an error icon. It now shows the message as a HUD instead ([#33190](https://github.com/raycast/extensions/issues/33190)).

## [Recover the session lock after Raycast unloads a command] - 2026-11-10

- Recover the session lock within seconds when Raycast unloads a command that holds it, instead of failing every Coffee command until Raycast restarts ([#33234](https://github.com/raycast/extensions/issues/33234)).

## [Preserve sessions during validation and schedule expiry] - 2026-11-03

- Reject invalid durations before replacing an active Coffee session, including requests from AI tools.
- Stop the observed scheduled session without affecting a newer manual session on macOS or Windows.
- Reduce blocking process inspection and consolidate menu visibility and schedule-stop handling.
- Offer a confirmed "Stop Likely Coffee Session…" menu item for a session that appears to predate the update, without adopting terminal `caffeinate` processes; it follows the Decaffeinate schedule rules when no Coffee session is running.
- Keep the menu bar populated while it refreshes instead of briefly showing an empty menu.

## [Avoid blank window in Caffeinate For] - 2026-11-03

- Run Caffeinate For without opening a view and close the launcher before process tracking starts.
- Clear root search for fresh duration arguments on the next run, while preserving startup and background-refresh ordering.

## [Recognize Coffee-owned caffeination] - 2026-11-03

- Track macOS sessions by persisted process ID and creation time, including across Raycast relaunches.
- Label external caffeination separately and preserve it when starting, replacing, or stopping Coffee.
- Keep the menu bar icon visible while external caffeination is active and clarify status messages.

## [Enhancement] - 2026-10-15

- Add "Prevent system sleep on AC power" preference (`caffeinate -s`), which stops the system from sleeping while it runs on AC power ([#31139](https://github.com/raycast/extensions/issues/31139)).

## [Fix] - 2026-09-29

- Use cache API to prevent menu bar icon flicker on background update cycles.
- Keep menu bar item visible until caffeination cache is initialized on startup to avoid flicker.

## [Fix, Enhancement] - 2026-09-26

- Keep the empty pot icon visible in the menu bar for 5 seconds after decaffeinating before hiding, preserving the decaffeinated state across Raycast restarts.
- Fix 1-frame blanking flicker when transitioning to decaffeinated state in the menu bar.
- Fix menu bar command not displaying the item when launched from Raycast root search while decaffeinated.
- Prevent a transient empty pot icon glitch in the menu bar when calling `decaffeinate` while already decaffeinated.

## [Fix] - 2026-09-21

- Close the `Caffeinate for ...` / `Caffeinate Until` window as soon as `caffeinate` is spawned, instead of holding an empty view open while the menu bar and status commands refresh.

## [Fix] - 2026-09-17

- Fix `Caffeinate for ...` and `Caffeinate Until` showing the HUD without actually starting `caffeinate` — the work now runs before the HUD closes the view command.

## [Fix] - 2026-09-15

- Restore inline hours, minutes, and seconds arguments for `Caffeinate for ...` and use an invisible view to reset command state after submission.

## [Fix] - 2026-09-14

- Converted the `Caffeinate for ...` command from inline arguments back to a Form so its state isn't persisted between invocations.

## [Enhancement] - 2026-08-30

- Add reason to `Caffeinate Status`, showing 4 types, examples:
  - `Caffeinate Until`: until 2:00 PM
  - `Caffeinate For ...`: 42m left
  - `Caffeinate While`: while Slack is running
  - `Schedule Caffeination`: schedule: Mondays from 11:00 to 15:00
- Add `Decaffeinate pauses running schedules` preference
- Add app icons to `Caffeinate While` command

## [Windows support] - 2026-08-25

- Add support for Windows platform
- Add app picker support to the "Caffeinate While" command on Windows
- Stop caffeination when the selected app window closes
- Filter out utility and system windows from the app picker
- Use platform-neutral wording in tools, AI instructions, README, preferences, and HUDs

## [Fix] - 2026-08-21

- Reduced background status refreshes to once per minute.

## [Fix] - 2026-08-20

- Fixed future caffeination schedules not activating automatically and ensured they stop at the configured end time.

## [Enhancement] - 2026-08-14

- Added an "instant on" feature: when the new _Start caffeination when Raycast starts_ preference is enabled, Coffee automatically keeps your Mac awake (indefinitely) shortly after Raycast launches. Manual decaffeination persists until the next Raycast restart.

## [AI Extension] - 2026-07-22

- Added AI tools to caffeinate until a specific date and time.
- Added AI tools to list, pause, resume, and delete recurring caffeination schedules.
- Expanded AI instructions and evaluations for the new workflows.

## [Enhancement] - 2026-06-28

- Redesigned the menu bar dropdown: quick-pick durations (10m, 30m, 1h, 2h, 4h, 8h, 12h) and `Indefinitely`, each with a checkmark and live countdown when active.
- Added `Until…` to the menu bar dropdown, which opens a date/time picker form.
- Merged the picker form into the existing `Caffeinate Until` command; the typed time argument is now optional (leave empty to use the picker).
- Clicking an active menu item now deactivates caffeination.

## [Fix] - 2026-06-05

- Fixed a typo in the "Caffeinate While" command description ("an certain app" → "a certain app").

## [Fix] - 2026-06-02

- Fixed the menu bar icon not updating immediately after caffeinating or decaffeinating.

## [Add Keyboard Shortcuts] - 2026-05-16

- Added a Toggle shortcut for pausing and resuming caffeination schedules.

## [Fix] - 2026-03-24

- Fixed zombie process accumulation by properly detaching the caffeinate process with spawn/unref
- Folded the `-u` flag into the main caffeinate process, eliminating periodic `caffeinate -u -t 1` spawning
- Removed stale process filter in menu bar status

## [Fix] - 2026-03-22

- Prevent zombie caffeinate child processes by keeping the spawned process referenced until exit.

## [Fix] - 2026-03-19

- Fixed zombie process accumulation caused by unreaped `caffeinate -u` child processes in the status command.

## [Fix] - 2026-03-17

- Fixed caffeination not preventing display sleep on macOS 26+ when running on battery power.

## [Fix] - 2026-01-27

- Fixed memory leak caused by zombie processes when starting caffeination.
- Fixed argument parsing bug in `generateArgs()`.
- Consolidated duplicate shell commands in menu bar to reduce process spawning.
- Added proper cleanup to prevent state updates on unmounted components.

## [✨ AI Enhancements] - 2025-02-21

## [Enhancement] - 2025-03-01

- Show caffeinate duration in menu bar item.

## [Enhancement] - 2025-01-31

- Added `Caffeinate Until` command.

## [Enhancement] - 2024-10-18

- Implemented schedule-based caffeination, allowing different schedules for different days
- Integrated NLP using regex to support natural language input for setting schedules
- Added pause, resume, and delete functionality for schedules
- Created README documentation

## [Update] - 2024-07-18

- Updated HUD show time to improve user experience.

## [Update] - 2024-05-24

- Fixed an issue that caused the extension to crash when the `Caffeinate Status` command was disabled.

## [Update] - 2024-05-19

- Replaced the form in the `Caffeinate For` command with arguments in the root search.
- Replaced the emojis in the `Caffeinate Status` command with Unicode characters for enhanced design consistency.
- Updated some menu bar icons.
- Fixed an issue where it was not possible to decaffeinate the Mac via the `Caffeinate Status Menu Bar`.
- Fixed an issue where the menu bar icon was not immediately updated when the Mac was caffeinated.
- Fixed the `Caffeinate While` command not working.

## [Update] - 2024-03-14

- Added the possibility to hide the icon when decaffeinated.

## [Update] - 2024-02-21

- Fixed bug that created zombie processes.

## [Update] - 2024-02-14

- Added support for alternative icon Menu Bar icon.

## [Update] - 2024-02-06

- Replace old taskbar icons with new SVG ones.

## [Fix] - 2023-11-26

- Squashed a few bugs.

## [Status command] - 2023-11-12

- Create separate status command.
- Optimized code.

## [Fix] - 2023-01-19

Fixed a bug that caused the extension to crash if the menubar command was not enabled.

## [Update] - 2022-12-09

- Added menubar icon to toggle and show subtitle status.
- Update to latest version of API.
- Rewrote the extension to be faster.
