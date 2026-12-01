# Network Diagnostics Changelog

## [Fix Wi-Fi Shown as Disconnected] - {PR_MERGE_DATE}

- Fixed Wi-Fi being reported as disconnected when macOS withholds the network name (it is only available with Location Services access). The connection status and signal strength are now shown regardless, and the network name is shown as hidden.

## [Update] - 2026-08-27

- Fixed Wi-Fi info failing on macOS Tahoe, where the `airport` utility was removed; Wi-Fi details are now read via the CoreWLAN framework.

## [Update] - 2023-09-22

- Added a new action inside local-network.tsx panel to open router IP address in browser (for accessing admin panel).

## [Initial Version] - 2022-10-27

Initial release.
