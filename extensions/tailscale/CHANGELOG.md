# Tailscale Changelog

## [Ping Devices and Toggle Shields up] - {PR_MERGE_DATE}

- Added a Ping action to devices that shows the reply path as a toast, or a ping error with Try Again and Copy Error actions
- Added Toggle Shields up to block or allow incoming connections to this device (`shields-up`)

## [Run Doctor] - 2026-12-14

- Added Run Doctor, which finds the Tailscale CLI or installs Tailscale for you, then checks that it's running and connected
- The menu bar shows Tailscale's own icon and stays visible, dimmed, when you disconnect, so you can reconnect from it. It also switches accounts, lists your devices and picks an exit node
- The extension now finds the Tailscale CLI on its own (the app, Homebrew, or `/usr/local/bin`) when the CLI Path preference is empty
- Errors say whether Tailscale is missing, not running, or disconnected, and offer Run Doctor, Try Again, and Copy Error
- Lists load without freezing Raycast
- Exit Node explains when your tailnet has no exit nodes, and devices that never connected no longer show a blank name or "Dec 31"
- "Use as Exit Node" now turns off LAN access; "Use as Exit Node and Allow LAN Access" turns it on
- Added a Debug Logging preference and a README
- Updated dependencies and cleared all known security advisories

## [Widgets] - 2026-12-11

- Added a Tailscale Status widget that shows whether Tailscale is connected or disconnected, with optional hostname, IP, exit node, tailnet name, online device count and health warning count. Its actions are Connect, Disconnect, Copy IP Address, Copy Hostname and Open My Devices
- Added a Tailscale Devices widget that lists the tailnet's other devices in rows, online ones first, each with a status dot and its Tailscale IP. Each device has Copy IP Address and Copy MagicDNS Name actions
- Updated `@raycast/api` to 2.16

## [Toggle Tailscale DNS] - 2026-09-29

- Added a command to toggle whether Tailscale accepts DNS settings from the tailnet (`accept-dns`) ([#31714](https://github.com/raycast/extensions/issues/31714))

## [List Services] - 2026-09-13

- Added a command to list and open services available in the tailnet.

## [Fix] - 2026-08-21

- Reduced background connection-status refreshes to once per minute.

## [Add new features] - 2026-05-07

- Added Menu bar indicator: shows an icon when connected, nothing when disconnected

## [Fix Account Switcher] - 2026-04-12

- Fix "Switch Account" not showing tailnet and account names correctly
- Show tailnet name in "Switch Account" command if multiple tailnets are available

## [Better Status Command] - 2026-03-18

- Optionally show hostname, tailnet name, and IP in the status command

## [Show User Login Name] - 2026-02-09

- Shows the user's login name as an accessory in the All Devices command
- Shows if a device advertises allowing SSH

## [Add new features] - 2025-07-30

- Distinguish Mullvad exit nodes from other exit nodes and show location

## [Add new features] - 2025-05-04

- Add `toggle connection` command

## [Fixes] - 2025-04-09

- Better handling of shared exit node ([#18258](https://github.com/raycast/extensions/issues/18258))

## [Add new features] - 2025-01-02

- Add `netcheck` command

## [Improvement] - 2024-11-08

- Provide UI indicator, and HUD message on `connect (tailscale up)` and `disconnect (tailscale down)` commands

## [Custom Admin Console URL] - 2024-07-05

- Add support for custom Admin Console URLs ([#12048](https://github.com/raycast/extensions/issues/12048))

## [Improvement] - 2024-05-23

- Remove trailing `.` from the end of MagicDNS addresses ([#12451](https://github.com/raycast/extensions/issues/12451))

## [Fixes] - 2024-04-09

- Increase default max buffers for `execSync` ([#10698](https://github.com/raycast/extensions/issues/10698))

## [Fixes] - 2024-04-08

- Fix buffer issue on large tailnets ([#10698](https://github.com/raycast/extensions/issues/10698))

## [Add new features] 2024-03-14

- Add connect (tailscale up)
- Add disconnect (tailscale down)

## [Improvements] - 2024-02-10

- Do not show Mullvad exit nodes in "All Devices" list
- Sort "All Devices", "My Devices", and "Exit Node" lists

## [Fixes] - 2023-12-29

- Fix account switcher command ([#9916](https://github.com/raycast/extensions/issues/9916))

## [Improved error handling] - 2023-09-30

- Added more explicit error views for when Tailscale isn't running, isn't connected, or isn't installed
- Fixes an error that prevented the "switch account" command from working

## [Add custom tailscale path] - 2023-09-07

- Added a preference for users to specify a custom path to the `tailscale` CLI

## [Improve UI for disconnecting exit node] - 2023-04-29

- Updated the icon and accessory text for the "Turn off exit node" action

## [Add new features] - 2023-04-19

- Added a command to view only devices owned by you
- Renamed "Network Devices" command to "All Devices"
- Added a command to quickly toggle between signed-in Tailscale accounts
- Added a command to select an Exit node
- Behind-the-scenes changes to how we fetch data from your local installation of Tailscale.
- Update screenshots
- Add contributors

## [Clean up action labels] - 2023-04-18

- Changed action labels like "Copy IPv4 address to clipboard" to "Copy IPv4"
- Changed "Admin Console" command to be `no-view`
- Removed unused variables and debug statements in code

## [Added Tailscale] - 2022-04-02

Initial version code
