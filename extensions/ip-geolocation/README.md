# IP Geolocation

Show local and public IPv4/IPv6 address.
Query geolocation for any IP address or domain.
Compare geolocation across multiple providers.
See whether an IP is a Tor exit, an iCloud Private Relay address or on a VPN or datacenter list.

## Compare IP Providers

Look up an IP address across eight free geolocation and registry providers in parallel to see where they agree or differ:

- [ip-api.com](https://ip-api.com)
- [ipwho.is](https://ipwho.is)
- [ipapi.is](https://ipapi.is)
- [ipinfo.io](https://ipinfo.io)
- [InternetData](https://internetdata.io)
- [IP2Location.io](https://www.ip2location.io)
- [WhatIsMyIPer](https://whatismyiper.com) (location from DB-IP Lite, network from IPinfo Lite)
- [rdap.org](https://rdap.org)

## Privacy Lists

Turn on **Show Privacy Lists** in the extension preferences (off by default) and Query IP Geolocation and My IP Geolocation also show whether the address is on these public lists. The address is then sent to the free [whatismyiper.com API](https://whatismyiper.com/api):

- **Tor Exit**: the Tor Project's exit list
- **iCloud Private Relay**: Apple's published egress ranges
- **VPN or Datacenter**: the X4BNet VPN and datacenter lists. A match means a VPN exit or a hosting range

"Not checked" means the API gave no answer for that list, not that the address is clean. For VPN or Datacenter the API only reports matches, so an address that is not on that list also shows "Not checked". If the check fails, a toast says so and offers to retry. No API key is needed (60 requests a minute).

**IP Geolocation** Query Service from [ip-api.com](https://ip-api.com). The following notes are from the official website

**Do I need an API key for the free endpoint?**

> We will never require an API key or registration and the API schema will not change.

**How many requests can I do?**

> Our endpoints are limited to 45 HTTP requests per minute from an IP address. If you go over this limit your requests will be throttled (HTTP 429) until your rate limit window is reset.
> If you need unlimited queries, please see our [pro service](https://members.ip-api.com/).

Want to check the time around the world or find the time by IP address? Try **World Clock**. [©koinzhang](https://www.raycast.com/koinzhang)

<a id="install-extension-button" title="Install World Clock Raycast Extension" href="https://www.raycast.com/koinzhang/world-clock#install">
<img height="64" style="height: 64px" src="https://assets.raycast.com/koinzhang/world-clock/install_button@2x.png"></a>
