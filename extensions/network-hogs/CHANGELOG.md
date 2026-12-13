# Changelog

## [Fix Sampling Errors] - {PR_MERGE_DATE}

- Fix "nettop returned an invalid PID." when the macOS kernel has network connections, such as SMB, NFS or FUSE-T mounts. Their traffic now shows as kernel_task.
- Fix "Unable to read the macOS process list." when a process runs as the `nobody` user.

## [Add Widget] - {PR_MERGE_DATE}

- Add a Top Network Apps widget that shows the busiest apps and their current network rates above Root Search.

## [Initial Version] - 2026-10-29

- View live per-app download and upload rates with helper processes grouped under their app.
- Inspect traffic charts with optional sample transitions, session usage, and contributing processes.
- Pause monitoring, show quiet apps, copy a summary, and quit apps from Raycast.
- Show the busiest app in the menu bar with a configurable traffic threshold.
- Ask Raycast AI about current network activity with a read-only tool.
