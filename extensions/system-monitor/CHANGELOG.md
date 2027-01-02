# System Monitor Changelog

## [System Monitor Widget] - {PR_MERGE_DATE}

- Add a System Monitor widget for Root Search with CPU, memory, disk and battery gauges, in ring or dial style
- Click a gauge to open the matching Activity Monitor tab, the same action the System Monitor panes use
- Toggle each gauge and set the refresh interval in the widget settings; the widget samples only while Raycast shows it

## [Widgets] - 2026-12-13

- Add a Root Search widget. Shows CPU utilization and macOS memory pressure with used-memory percentage. Updates every 15 seconds while visible and once a minute in the background.

## [Fix Unit Rollover] - 2026-11-27

- Show sizes and rates that round up to 1024 in the next unit ("1 MB/s" instead of "1024 KB/s")

## [Copy System Info] - 2026-10-24

- Add a Copy Info submenu (⌘⇧C) on System Info to copy the macOS version, hostname, model, chip, serial number and other values

## [Compact Layout] - 2026-10-13

- Restructure the main view as a sectioned entity list (Overview / CPU / Memory / Disk / Power / Network) with colored percentage tags on the CPU, Memory, Disk and Power rows
- Show every mounted volume as its own Disk row with a capacity tag; the boot volume's pane carries SMART status, physical-disk details and the live I/O rate (the "Disk" default tab opens on the boot volume)
- Render per-core CPU usage as one wrapping row of colored tags, labeled by Performance/Efficiency cluster on Apple Silicon when the mapping can be verified via IORegistry (plain `C1…Cn` otherwise)
- Compact the CPU and Memory panes so they fit a default Raycast window without scrolling: one-row temperature, fans and load average, paired memory breakdown, top 3 processes directly under usage
- Lead System Info with live uptime and process count (polled only while the row is selected), pair related spec-sheet rows, and fold the storage rows into the boot volume's Disk pane
- Color CPU temperature by severity and load average by load ÷ core count; add row icons to System Info
- Color the Memory tags from macOS's own memory-pressure level instead of the used percentage

## [Add Ask AI System Status] - 2026-09-27

- Add Ask System Monitor in Raycast AI with current CPU, memory, disk, and battery readings
- Add YAML evals for disk availability, CPU usage, and memory pressure questions

## [Menu Bar Process Safety] - 2026-09-21

- Keep background refreshes process-free by collecting CPU and storage without external programs
- Keep the menu-bar Memory reading consistent with the Memory tab; the background refresh reuses the last value collected when the menu was opened
- Reuse cached network, temperature, and battery values until the menu is opened instead of starting `nettop` or `temperature-reader` every 10 seconds
- Prevent overlapping background workers with a stale-recoverable cross-process lease
- Validate and bound the versioned menu-bar snapshot cache

## [Disk Tab] - 2026-08-05

- Add a Disk tab with capacity, per-volume breakdown, APFS volume details and live disk I/O rates via `iostat`
- Show SMART disk health, medium type and physical disk details
- Distinguish "no throughput sample yet" from "zero throughput" so the first render never claims a fabricated 0 MB/s
- Poll disk throughput only while the Disk tab is active, like the other tabs

## [Apple Silicon Fan Monitoring] - 2026-08-04

- Add fan RPM readings to the CPU view via a bundled SMC reader helper (`tools/smc-fan-reader.m`), following the same pattern as the existing temperature reader
- Report fanless Macs as "Not available on this Mac" instead of showing an error or empty state

## [Improvements] - 2026-08-03

- Extract parsing and stat derivation into a tested `src/lib/` layer with a vitest harness
- Poll only the active tab; inactive monitors stop shelling out to system tools
- Reset rate baselines on tab switch so the first reading after switching back is a real measurement
- Add per-core CPU usage and CPU hardware context (chip and core count) to the CPU view
- Add GPU / unified memory reporting and model year to System Info
- Expand Memory view with active, inactive, wired, compressed, purgeable, swap, and memory pressure stats
- Add Copy System Report, Open System Settings, and Open System Information actions
- Add semantic color highlighting for percentages and unavailable values across detail views
- Fix process rows with narrow PIDs being dropped from top-process lists
- Document what the extension reads and what the system report contains in a README privacy section

## [Eliminate Zombie Processes] - 2026-03-20

- Replace all `exec()` calls with `execFile()` to avoid spawning shell processes
- Remove `systeminformation` and `os-utils` dependencies (both spawn child processes internally)
- Rearchitect menubar command to align with Raycast's menu-bar lifecycle (load → render → unload)
- Cache menubar data to disk via Raycast Cache API to prevent flicker between interval restarts
- Cache `system_profiler` results for battery condition/capacity (rarely changes, slow to fetch)
- Poll for live updates only while the menu is open (2s interval via `useInterval`)
- Parallelize system data fetches with `Promise.all` for faster command execution
- Fix `pmset -g log` buffer overflow in Power Monitor view

## [Fix Zombie Process Accumulation] - 2026-03-20

- Add revalidation guards to prevent overlapping child process spawns in the menubar command
- Increase polling intervals (1s → 3s for stats, 3s → 5s for temperature) to reduce process spawn rate

## [Fix Stale Menubar Readings] - 2026-03-16

- Enable background refresh for the menubar command so pinned stats stay up to date

## [Fix Temperature Polling] - 2026-03-16

- Moved temperature sensor polling to a dedicated 3s interval to prevent stale readings

## [Added Menubar Pin-to-Display] - 2026-03-04

- Click any stat in the menubar dropdown to pin it as persistent text next to the icon
- Supports CPU, temperature, memory, battery, network, and storage
- Click again to unpin

## [Added Temperature Monitoring] - 2026-02-19

- Added temperature view under CPU section
- CPU temperature displayed in menu bar dropdown

## [New Additions & Chore] - 2026-02-02
- Added customisable tags for menubar entries
    - Universal tags
        - `<BR>` for line breaks
        - `<MODE>` for display mode(toggles between "Free" and "Used")
    - Module specific tags can be seen by hovering over the preferences text box
- Made Loading tags use `…` consistently instead of `...`
- Updated free and used preference to be per-module for cpu, memory, disk and battery usage
- Removed displaymode field from menubar


## [Toggle Display Mode + Modernize + Add README] - 2026-01-19

- Add a preference to toggle between free and used display modes for CPU, Memory and more (ref: [Issue #24612](https://github.com/raycast/extensions/issues/24612)).
- Modernize extension to use latest Raycast configuration.
- Add README.md.

## [New Additions] - 2025-08-05

- Add a new preference option for the `Menubar System Monitor` command to customize the menu bar icon.

## [Improvements] - 2025-06-04

- Improve the script to ensure it waits for the Activity Monitor to open before clicking the radio button

## [Improvements] - 2025-03-17

- Improve the `onAction()` so it can open the Activity Monitor directly without selecting a tab

## [New Additions] - 2025-03-11

- Add a new menubar feature to display system monitor information in the menubar

## [Update] - 2025-03-03

- Update the action to open the corresponding tab in the System Monitor

## [Fix] - 2025-01-02

- Fix issue when showing battery level on Intel-based Macs

## [Chore] - 2024-11-24

- Fixed wording in description

## [Fix] - 2024-08-12

- Fix issue when showing processes that consume more than 9Gb of RAM

## [Update & New Additions] - 2024-04-26

- Update dependencies and `package.json` file structure to follow the latest version from Raycast
- Overall code improvements
- Add Battery Temperature

## [New Additions] - 2024-02-09

- Add new System Info panel
- Update screenshots
- Use default _internal_ Raycast icons
- Improve code readability

## [Update] - 2023-10-17

- Improve performance

## [Update] - 2023-08-07

- Added preference to select active tab

## [Update] - 2023-06-14

- Added better wording for the battery charge status

## [Update] - 2023-06-12

- Added Time on Battery

## [New Action] - 2023-05-31

- Added Open Activity Monitor action

## [New Additions] - 2022-07-12

- Updated CPU monitor to show load average and process list of highest CPU consumption
- Updated memory monitor to show Disk Usage and process list of highest RAM consumption
- Added network monitor
- Added power monitor

## [Update] - 2022-06-20

- Updated Raycast API to 1.36.0
