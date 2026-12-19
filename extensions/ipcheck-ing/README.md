# IPCheck

All your IPs at a glance — every local interface and every external vantage point, each with the place and network behind it.

## Commands

- **Show My IPs** — every local and external IP in one list, grouped by kind, with city, country and flag. Press `↵` on any IP for its full record, or `⌘F` to look up a different address. Sources that fail are listed separately with the actual reason, not a fake entry.
- **Query IP** — the full picture behind any address: location on a map, coordinates, time zone, ISP, AS, and whether it belongs to a mobile network, a proxy or a hosting provider. Takes the IP as an argument, so `Query IP 1.1.1.1` works straight from root search.
- **IP in Menu Bar** — your current external IP and its country flag, always one glance away. Pick the source, the label style, optional custom `IP=Text` / CIDR overrides (for example `1.2.3.4=🏠, 5.6.7.8=🏢`), and how often it refreshes (5–60 minutes); IPv6 addresses can be shortened to their first two segments so the label stays narrow. macOS only, since Raycast has no menu bar on Windows.

## Widget

**My IP** puts your IPs at the top of Root Search, each with its flag and city, refreshed every 10 minutes in the background and whenever Raycast opens. Click an IP to copy it.

- **First IP** — which source comes first; the narrowest card shows only this one until you page through the rest.
- **Also Show** — the other external IPs, local IPs as well, or nothing else. An IP reported by several sources appears once.
- **Style** — _Large_ shows one to four IPs depending on the card's width, _List_ three to nine.
- **Hide IP addresses** — shows the city instead, for screenshots and screen sharing. Copying still gives the full IP.

## Sources

External IPs come from Cloudflare (IPv4 and IPv6) and IPCheck.ing (IPv4, IPv6 and DualStack — the dual-stack endpoint reveals which protocol your network prefers), the same sources [MyIP](https://github.com/jason5ng32/MyIP) uses. Every source can be turned on or off in the extension preferences.

City labels on the list and the widget come from ipwho.is over HTTPS. The full IP record in the detail view comes from ip-api.com, whose free tier is HTTP-only; when that request fails, ipwho.is answers over HTTPS instead, without the mobile, proxy and hosting flags. The menu bar uses neither: the country comes from the source's own `cdn-cgi/trace` response, so a background refresh every few minutes never spends a lookup. Lookups are cached for 24 hours, and reserved addresses are recognized locally — they never leave your machine.

For speed tests, DNS leak tests, WebRTC detection and more, see [IPCheck.ing](https://ipcheck.ing).
