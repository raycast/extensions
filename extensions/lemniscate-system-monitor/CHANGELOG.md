# Lemniscate | System Monitor Changelog

## [System Usage Widget and Windows Performance] - {PR_MERGE_DATE}

- Add the System Usage widget, with CPU and memory gauges
- Search all apps and processes, by app name, process name or PID, instead of only the top 10
- Show the app name of each process on Windows, such as Visual Studio Code for Code.exe
- Read memory on Windows without starting a PowerShell process each time
- List processes on Windows about 50 times faster, from a single PowerShell process
- Group the processes of each app, with their CPU and memory added up, and kill them together
- Show the current CPU usage of each process on Windows from the first reading, instead of its average since it started
- Remove System Idle Process from the list of top processes
- Ask for confirmation before killing a process

## [Initial Version] - 2026-01-09
