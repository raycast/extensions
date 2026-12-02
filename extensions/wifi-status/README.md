# Wi-Fi Status

**Is it my Wi-Fi, my router, my provider, DNS, or the website?** Wi-Fi Status answers in one sentence, says what it means for video calls, gaming, 4K streaming and big downloads, and puts the fix right next to the problem.

Other network extensions show numbers or do one action. Wi-Fi Status measures the Wi-Fi link, the router, the internet and DNS together, names the one part that limits you (or says there is nothing to fix), and tells you what to do.

## Commands

**Wi-Fi Status**: one list with a detail pane.

- **Overview**: the verdict, the key numbers, the path Mac → Wi-Fi → Router → Internet → DNS, and what it means for each activity.
- **Wi-Fi, Router, Internet, DNS**: a calm chart of the last 3 minutes, the readings, what they mean and what to do.
- **Speed**: your last result, or press Enter for a test with download, upload and a bufferbloat grade (A+ to F).
- **Nearby Networks**: how crowded your channel is, with a recommendation only when another channel is clearly freer.
- **This Mac & Path**: open connections and the apps holding the most, packet size (MTU), VPN and public IP.
- **Addresses**: Wi-Fi name, access point, local IPv4 and IPv6, MAC address, router, DNS servers, public IP and Tailscale addresses. Enter copies one, ⌘⇧C copies all.
- **One website won't load?** Type it in the search bar. Wi-Fi Status checks its DNS, the site's own answer, this Mac's connections, the packet size and your public IP, and says what to do. A 403 or 429 is the website refusing your address, not your router.

Fixes are in each pane's actions (⌘K): Reconnect Wi-Fi, switch to a faster DNS (Compare and Switch DNS), flush the DNS cache, renew the address, open the router's page, and **Find a Better Spot** (a live signal score, optionally spoken, to walk to the best spot). **Copy Check for AI** (⌘⇧A) copies what was measured plus the Terminal commands to verify it, for any AI assistant.

**Wi-Fi Status in Menu Bar**: signal bars and the key number per layer; copy the Wi-Fi name, local IP or public IP; reconnect Wi-Fi; run a speed test. Optional: a speed test when you join a new network (off by default).

**Run Speed Test in Background**: a test without a window, used by the automatic speed test. Disabled until you enable it.

With Raycast AI, ask "@wifi-status why is my Zoom lagging?" and it answers from live readings.

## How to read it

- A reading gets the accent color only when it limits something you do. Everything else is plain information.
- Numbers are calm: the median of the last few measurements, a color changes only after it held three times, and charts keep a fixed scale.
- The verdict names one cause. Lost or late packets on a noisy channel are the Wi-Fi's; the provider is named only when the internet drops packets or answers unevenly; a steady high ping says what it limits (gaming).
- "Not measured" means a reading couldn't be taken. On networks that block pings (hotels, offices) the Overview says "Pings blocked" when websites still load.

## Network names and Location

macOS shows Wi-Fi names only to apps allowed to use Location, because nearby network names reveal where you are. Everything else works without it.

Choose **Show Network Name** (⌘K): Wi-Fi Status creates a small helper app in its own data folder and macOS asks once. It is used only to read network names; nearby access point addresses are dropped inside the helper. An extension update can ask again. Change it in System Settings → Privacy & Security → Location Services.

## Privacy

No servers, no analytics. Wi-Fi Status only contacts what it measures:

- **Pings**: your router, the internet target (1.1.1.1 by default, changeable), a second target (8.8.8.8, or 1.1.1.1 when 8.8.8.8 is the main one), and 8.8.8.8 for the packet-size test.
- **IPv6**: once a minute, one request to `https://[2606:4700:4700::1111]/cdn-cgi/trace`.
- **DNS**: a random name (`wfs-….example.com`) at your DNS, Cloudflare and Google to time them; `example.com` at your DNS; `one.one.one.one` at your DNS and Google to compare answers; your public IP's provider via Team Cymru's DNS service (this sends your public IP to Team Cymru).
- **Web**: `captive.apple.com` to detect login pages, `https://1.1.1.1/cdn-cgi/trace` for your public IP.
- **Speed test**: Apple's networkQuality servers, about 1 to 2 GB per test. The automatic test is off unless you turn it on.
- **Website check**: the site's name at your DNS, Google and Cloudflare, one request to the address your DNS gave for the site (redirects are not followed) and one to apple.com, a ping to 8.8.8.8, and your public IP.
- **Raycast AI** (only when you ask): the verdict and readings, never your network name, access point, public IP or this Mac's addresses.

Stored on your Mac only: chart images in the extension's folder (removed after 5 minutes), speed results keyed by a hash of your router's address, the menu bar's last readings without network name, access point or public IP, and the DNS servers you had set by hand when Switch DNS replaced them (for Restore Previous DNS).

## Requirements

macOS 14 or later. Flush DNS Cache and Renew Address ask for your administrator password; switching DNS needs it only on non-admin accounts.

## Credits

Chart labels use [Departure Mono](https://departuremono.com) by Helena Zhang, SIL Open Font License 1.1 (`assets/fonts/DepartureMono-OFL.txt`).
