# Wi-Fi Status Changelog

## [Initial Version] - {PR_MERGE_DATE}

- One command, **Wi-Fi Status**: a list with a detail pane, like Clipboard History. Overview (the verdict, the path Mac → Wi-Fi → Router → Internet → DNS, the quality of each part and what it means for video calls, gaming, 4K streaming and big downloads), then Wi-Fi, Router, Internet, DNS, Speed, Nearby Networks and This Mac & Path.
- Type a website in the search bar to check why it won't load on this network.
- The speed test runs inside the Speed pane with live gauges: download and upload in plain words and a bufferbloat grade A+ to F.
- The Overview as one picture: the verdict in large text, big numbers for Wi-Fi, router, internet, DNS and the last speed test, one latency graph, this Mac's live traffic, the path and the four activities.
- Every pane shows its chart first and the words below it; charts are transparent and draw their line from the second reading on.
- The Overview and the result panes are built from several modest images, so Raycast never cuts them.
- Check a website: plain next steps per outcome (refused, timeouts everywhere, DNS differs, only this site) and the commands to verify it yourself.
- At a glance on the Overview: every key metric with its value and a small trend line.
- A plain line when a VPN carries your traffic (the numbers measure the path through it).
- Change Ping Target on Internet, Compare and Switch DNS on DNS, and Pause Background Checks.
- Calm numbers and charts: medians of the last samples, a color changes only after it held for three samples, fixed chart scales, charts redrawn at most every 10 seconds.
- Orange and red only when something limits what you do; everything else is plain information.
- Fixes in each pane's actions: reconnect Wi-Fi, switch to a faster DNS, flush the DNS cache, renew the address, open the router's page, Find a Better Spot.
- Menu bar item with an optional automatic speed test when you join a network (Run Speed Test in Background, off until you enable it).
- Raycast AI tools, and Copy Check for AI for any assistant.
- Addresses: the Wi-Fi name, access point, local IPv4 and IPv6, network port, MAC address, hostname, router, DNS servers, public IP and provider, and Tailscale addresses in one picture; pick one to copy or copy all (⌘⇧C). Copy Wi-Fi Name, Copy Local IP and Copy Public IP on the item and in the menu bar.
- Open Wi-Fi Settings and Open Network Settings on the Wi-Fi and Addresses items (Open Wi-Fi Settings also in the menu bar).
