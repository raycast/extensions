# MyIP Changelog

## [Configurable public IP providers and independent address caching] - {PR_MERGE_DATE}

- Default to ipify globally, with IPIP and custom HTTPS endpoints as manual alternatives; show provider guidance if public IP lookup fails.
- Use Raycast's native proxy support and expose provider settings in both command menus, without custom proxy routing.
- Cache IPv4 and IPv6 separately for five minutes across commands and refresh when the network changes; keep the selected menu-bar address family stable during refresh, and show user-initiated refresh progress and completion feedback.
- Handle IPv6-only connections while preserving existing command IDs and copy actions.
- Remove unused provider options and use a supported one-minute background interval.
- Restore the IP address list view and on-demand grouped IP Lookup details for both public address families, with target validation, a short cache and rate-limit handling; keep all four address categories visible, with clear unavailable states and advanced interface diagnostics.

## [Rewrite the IP view] - 2026-12-15

- Replace the list view with a two-line Internal IP / External IP view.
- Press Enter to copy the external IP; press Cmd+Enter to copy the internal IP.
- Remove the IP Lookup and Torrent History actions.
- Keep the IP in Menu Bar command.
- Show IPv4 only in the main view; IPv6 remains available in the menu bar.

## [Security update] - 2026-12-15

- Fixed a security issue in a component the extension relies on

## [Improve README] - 2026-12-15

- Rewrite the README to explain what each command does.

## [Update] - 2026-06-11

- Remove unused ip dependency (clears CVE-2024-29415)

## [Update] - 2026-06-01

- Add "IP in Menu Bar" command to display your IP address in the macOS menu bar

## [Update] - 2025-09-15

- Add Windows support
- Typescript fixes
- Display IPV4 details even when using IPV6
- Bump deps
- Use newest eslint config

## [Update] - 2025-02-21

- Redesigned the icon to be more consistent with the Raycast style and better looking

## [Update] - 2024-12-06

- Updated metadata images

## [Update] - 2024-11-25

- Add display multiple local IPs with index in accessories

## [Update & refactor]

- Remove `axios`, rewritten fetch using `node-fetch` & `@raycast/utils`
- Bugfix where ip lookup was not working properly (#11290)
- Updated dependencies

## [Update] - 2023-03-11

- Fixed IP Lookup not working
- Remove obsolete code

## [Update] - 2023-03-10

- Made local ip copiable regardless of whether the public ip is successfully obtained
- Migrate to the latest raycast api version

## [Added Additions] - 2022-03-17

- Added local-ip list items
- Updated the raycast api version.
