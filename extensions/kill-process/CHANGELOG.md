# Kill Process Changelog

## [Update tooltip] - {PR_MERGE_DATE}

- Update subtitle/accessory tooltip

## [macOS Physical Footprint and Responsibility Grouping] - 2026-12-20

- Report macOS physical memory footprint (`ri_phys_footprint`) via native Swift `proc_pid_rusage` (with fallback to `ps rss` for protected system processes)
- Group external helper processes and multi-process binaries under their responsible owner via macOS `responsibility_get_pid_responsible_for_pid`

## [Widgets] - 2026-12-13

- Add Top CPU Processes, Top Memory Processes Root Search widgets.

## [Crash Fix and Windows Improvements] - 2026-12-03

- Fixed the command ending in "Something went wrong" (`Request timeout after 5000ms`) when Raycast answers a render late, which happens on a busy machine or while the Raycast window is hidden: a late answer no longer ends the command, the list simply updates on the next refresh
- The list renders only what fits in the Raycast window (12 rows) and loads more as you scroll, and each refresh updates it once instead of several times, which sends Raycast a small fraction of the data it used to
- Processes with the same CPU or memory usage keep their order between refreshes, and the selected process stays selected and on screen when a refresh reorders the list
- Fixed a crash when the search text contained characters such as `(` or `+` while **Search Process Paths** was enabled
- **Search Process Paths** now matches anywhere in the executable path, so it also works on Windows
- Removed the brief "No Processes Found" flash when the command opens
- Apps that have stopped responding are listed first on Windows, in their own "Not Responding" section, whatever the sort order
- **Kill** now works on Windows for processes without a window, which it used to refuse with a misleading message about privileges, and for frozen apps, which it used to report as killed while they kept running. The result is checked: a process counts as killed only once it is gone
- When an app is asked to close and stays open (for example because it asks to save your work), a "Still Running" message offers **Force Kill**
- When Windows refuses a kill for lack of rights, the message offers **Retry as Administrator**, which shows the Windows administrator prompt (closes #26898)
- A process is identified by its id and its creation time. A confirmation, a "Force Kill" or an administrator prompt that stays open can no longer end a different process that was given the same id in the meantime
- Whether a process has a window, and whether it is frozen, is checked at the moment of the kill, so an app that recovered or opened a window since the list was read is asked to close instead of being forced
- **Kill All** on Windows compares the name exactly; names with brackets or typographic quotes no longer match other processes or break the command, and killing a name nothing has says so
- **Restart** on Windows starts the app in its own folder again, works with paths that contain brackets or typographic quotes, and leaves the process alone when its executable is gone
- Processes whose death crashes the system or ends your session (such as `csrss` or `lsass`, `launchd` or `WindowServer` on macOS) always ask for confirmation before **Kill**, **Kill All** and **Restart**, even with **Never Ask for Confirmation** enabled
- GPU usage is shown next to CPU and memory on Windows, and the list can be sorted by it
- The command opens with the list from last time on Windows and replaces it as soon as the current one is read (about a second, longer on a busy machine); rows have no actions until then, because process ids may have been reused
- CPU usage on Windows is shown from the first list on, and the process list, CPU and GPU usage and window state are read in one PowerShell run per refresh instead of two
- Non-ASCII process names and paths are read correctly on Windows
- **Restart** and **Force Restart** have keyboard shortcuts on Windows
- The process list also loads when PowerShell runs in Constrained Language Mode (without the "Not Responding" section)
- AI: memory values are described in the right unit (KiB); killing a process on Windows reports whether it really ended and refuses when the process id now belongs to a different program; a process id must be a positive number on both platforms; the confirmation shows the name the id belongs to and warns about system processes
- Windows: a process that a service keeps starting again can now be dealt with at the source. **Stop Service** asks Windows to stop the service, which stays off until something starts it again or Windows restarts; **Disable Service** also keeps Windows from starting it
- After killing a process that a running service started, the message names the service and offers **Stop Service**; the window stays open for that message, whatever the **After Killing** preferences say
- Services disabled from here are listed under "Disabled Services" with **Enable Service**, which restores their previous start mode and starts them. The entry is stored before anything is changed, and entries for services that were removed or enabled by other means are dropped
- Only services that run in a process of their own, from outside the Windows folder, and that no running service depends on can be changed; all others are named but never touched. Every change is confirmed first and goes through the Windows administrator prompt, and the elevated step checks again that it is the same service before it acts. A stop is never forced, so services that depend on it are not taken down with it

## [System Uptime] - 2026-11-24

- Show how long the system has been up next to the process count (closes #33499)

## [Improve README] - 2026-11-24

- Rewrite the README to explain what each command does.

## [Fix] - 2026-11-10

- App and process names with non-ASCII characters (e.g. `企业微信.app`) no longer show as escaped text such as `M-dM-<M^A...` on macOS (fixes #25334)

## [Added new screenshots] - 2026-10-13

## [Fix] - 2026-09-16

- App grouping now works on Windows, where it groups a process with the helpers it spawned (fixes #26386)
- Killing a grouped app on Windows now terminates every process in the group rather than only the main process and its children
- Grouped rows on Windows keep the app's icon instead of falling back to a generic one

## [Fix] - 2026-09-14

- Fixed truncated memory values in the process list by formatting accessories compactly (binary units without spaces, e.g. `100MiB` instead of `105 MB`, one decimal for CPU)

## [Improvements] - 2026-06-25

- App grouping is now enabled by default and groups processes by `.app` bundle path for more accurate CPU and memory totals (fixes #25095)
- Killing a grouped app now terminates all related child processes, not just the main process
- Grouped apps show how many processes they include in the subtitle
- Auto-refresh is disabled when the extension launches in the background, preventing timeout errors while idle (fixes #28391)
- The loading indicator only appears on the initial fetch; background refreshes no longer flash the list
- Added empty states for failed fetches and when no processes are found

## [Bugfix] - 2026-05-27

- Prevented background refreshes from overlapping and surfacing timeout errors while the process list is left open.

## [Added Restart Action] - 2026-04-08

- Added `Restart` and `Force Restart` actions for restartable processes

## [Added Kill All action] - 2026-04-01

- Added action to kill all processes with the same name
- Added AI tool `killall-process` to allow natural-language "kill all <process>" commands via AI

## [UX Improvements] - 2026-02-11

- Removed the redundant **Default Sort By** preference (sorting is now persisted via the command dropdown)

## [UX Improvements] - 2026-02-10

- Reorganized preferences into clearer sections
- Avoid showing a redundant subtitle when it matches the process name

## [Preferences] - 2026-02-04

- Added preference to skip kill confirmation dialogs

## [Fixes and Improvements] - 2026-01-13

- Added shortcut for the **Copy Path** action
- Added shortcut for the **Reload** action to the Windows version

## [Windows Fix] - 2026-01-12

- Fix powershell command on Windows by adding -NoProfile

## [Fixed Force Kill in MacOS] - 2025-12-16

- Fixed force kill for MacOS by encapsulating the kill command within a zsh shell

## [Windows Fix] - 2025-12-02

- Fix CPU and Memory values on Windows

## [AI Updates] - 2025-11-27

- Extract AI instructions from package.json into dedicated `ai.yaml` file
- Fix and clarify AI eval criteria wording, and improve the instructions for some edge cases

## [Windows Support] - 2025-08-29

- Add support for Windows

## [Added Force Kill] - 2025-06-10

- Force kills the chosen process with sudo (requires enabling sudo authentication with fingerprint)

## [✨ AI Enhancements] - 2025-02-21

- Added AI Extensions support allowing natural language interaction with the extension

## [Improvements] - 2024-09-05

- Adopted separate accessories for CPU and memory usage, including icons
- Added a dropdown to the command list for sorting processes by CPU or memory usage
- Added a section title for the command list
- Removed the checkmark emoji from toast message to avoid redundancy with the success toast style
- Shortened the extension description to fit the space of the Store extension
- Improved the description of preferences for better clarity

## [Back Root Search After Process Kiled] - 2024-03-01

- Added preference to go back to root search after a process is killed

## [Kill Multiple] - 2023-11-09

- Added preference to kill multiple processes without reopening Raycast

## [Sort by memory and App aggregation] - 2023-06-22

- Now can sort processes by CPU or memory usage
- Now can aggregate processes of the same app

## [Auto Refresh] - 2023-06-13

- Add auto-refresh of the list, check preferences

## [Filter by PID] - 2023-03-20

- Add filtering pid functionality

## [Kill Process Improvements] - 2021-10-27

- Some tweaks and adjustments behind the scenes

## [Add Extension] - 2021-10-25

- Add Kill Process extension
