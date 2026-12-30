# MyIP

See your internal and external IP addresses in a list, or keep an address in the macOS menu bar.

## Commands

### My IP

Displays public IPv4 and IPv6 and each usable local address in separate rows, grouped by network type.

- Select an address and press `Enter` to copy it.
- Press `Cmd+R` (`Ctrl+R` on Windows) to refresh.
- Use the Action Panel to open provider settings.
- Select IP Lookup for a public address to view network and approximate location details. The selected IP is queried at ipapi.co only when explicitly opened, not during routine address refreshes. Successful details are cached locally for 15 minutes; manual refresh bypasses the success cache and rate-limit responses are respected. The existing service is retained for compatibility; its published anonymous free offering is limited to evaluation/development, not production deployment ([ipapi.co pricing](https://ipapi.co/pricing/)). Availability and permitted use depend on the provider.

### IP in Menu Bar

Displays the chosen IPv4 or IPv6 address in the menu bar. Click an address to copy it. The selected address family remains selected while refreshing or unavailable; a public address never temporarily changes to a LAN address. During a same-network refresh, the title retains the last valid selected public IP until the new result arrives; if unavailable, it shows a placeholder. Copy actions only use current results. Manual refresh uses the native loading indicator and shows a completion or failure HUD; background refreshes do not show notifications. The main menu always displays the four public/local IPv4 and IPv6 categories, with a status for unavailable addresses. Link-local IPv6 is labeled as such; exact link-local and virtual interface addresses remain in Advanced.

## Preferences

Open the My IP action menu (Cmd+K / Ctrl+K) or **Advanced → Extension Settings** in the menu-bar menu to access extension settings. Settings are shared by both commands.

- **Public IP Provider:** ipify (default, IPv4 and IPv6), IPIP (manual IPv4-only alternative), or Custom HTTPS Endpoint. Choose the provider in extension settings; the Configure Public IP Provider action in My IP or the menu bar’s Advanced settings opens those preferences. If public lookup fails, the extension prompts you to try another service. No system-region detection and no automatic cross-provider fallback. For Custom, enter an IPv4 and/or IPv6 HTTPS URL. Each must return a bare address of that family or JSON with an `ip` string; redirects, non-HTTPS and embedded credentials are rejected. Do not put secrets in URLs.
- Requests use node-fetch with Raycast's native proxy support. To use the system proxy, enable **Use System Proxy Settings** in Raycast’s Connection settings. The returned public address reflects the actual route used by the runtime, including VPN/TUN and proxy rules. The extension does not override proxy settings or guarantee an ISP address. Use IPIP if ipify is unreachable on your network.

The menu bar checks for changes every minute when background refresh is enabled. IPv4 and IPv6 are fetched and cached separately for 5 minutes across commands, scoped to the provider and current local network interfaces and proxy configuration. Unavailable address families are retried after one minute; a manual refresh bypasses the cache.
