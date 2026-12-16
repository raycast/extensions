# IPCheck Changelog

## [Custom Menu Bar Mappings] - {PR_MERGE_DATE}

- Add an `IP to Text Mappings` preference to **IP in Menu Bar** so known IP addresses or CIDR ranges can display custom text or emoji in the menu bar

## [Version 2.0] - 2026-12-16

- Add a My IP widget for Root Search: your IP in large type or several in a list, with the flag and city of each, a choice of which source comes first, and an option to hide the addresses
- Fall back to an HTTPS lookup in the IP details view when the ip-api.com request fails, for example where plain HTTP is blocked
- Recognize the reserved IPv6 range 2001::/23, which some VPN interfaces use, instead of leaving its location unresolved
- Say so when there is no record of an address, instead of showing a map of 0, 0
- Hold the map's place while it loads, so the IP details view no longer jumps

## [Version 1.2] - 2026-08-17

- Add Windows support
- Add a Query IP command — look up the location, ISP and network behind any IPv4 or IPv6 address, straight from root search
- Add an IP details view with a map, region, city, coordinates, time zone, ISP, AS and mobile / proxy / hosting flags
- Add an IP in Menu Bar command (macOS) that keeps your external IP one glance away, with a configurable source, label style, refresh interval and an option to shorten IPv6 addresses in the label
- Align the external sources with MyIP: Cloudflare (IPv4/IPv6) and IPCheck.ing (IPv4/IPv6/DualStack)
- Show cached results instantly while fresh data loads, and cache location lookups for 24 hours
- Group the list into External and Local sections, with an address-family tag on every entry
- Show why a source is unavailable instead of listing a fake "Get IP Failed" entry
- Answer reserved and private addresses locally, without any network request
- Cap every request with a timeout so an unreachable source can no longer hang the command
- Resolve list locations over HTTPS, and send a proper User-Agent to every service
- Modernize the internals: the runtime's built-in fetch instead of node-fetch, @raycast/utils hooks, flat ESLint config

## [Version 1.1] - 2025-01-02

- Add options to choose IP sources to fetch from
- Improve code quality

## [Version 1.0] - 2024-12-16

- Initial Release
