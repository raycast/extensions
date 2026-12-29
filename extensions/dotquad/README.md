# Dotquad for Raycast

See your public IP address and VPN status, test your internet speed, look up any IP address or domain, check a link, and grade a domain's security, from Raycast. It needs no account or API key.

## Commands

| Command                  | What it does                                                                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Show My IP**           | Your public IP address, where it appears to be, its network, and whether it belongs to a VPN, proxy, Tor, hosting company or relay. Below it, this Mac's side: whether a VPN carries its traffic, its local IP, router and DNS servers |
| **Test Internet Speed**  | Download, upload, latency, and how much latency rises while the line is busy. It takes about 20 seconds and uses up to 1.3 GB, and leaving the command stops it                                                                        |
| **Look up IP or Domain** | An IP address, domain, ASN or CIDR range. Links and addresses with a port work too                                                                                                                                                     |
| **Check Link**           | The warning signs of a scam in a link, and where it really goes, before you open it                                                                                                                                                    |
| **Grade Domain**         | A grade from A+ to F for HTTPS, email, DNS, registration and DNSSEC, with how to fix each problem                                                                                                                                      |

In a lookup, Return copies the selected value. ⌘⇧C copies everything as text, ⌘⇧J copies it as JSON, and ⌘O opens the full result on [dotquad.app](https://dotquad.app). Address lookups name the source of each field.

## Raycast AI

Mention `@dotquad` in Raycast AI to ask things like "Am I on a VPN?", "Is this link safe?" or "Why is example.com graded C?". It asks you before running a speed test.

## Look up what you paste

To look up an address straight from Raycast's search, add **Look up IP or Domain** as a [fallback command](https://manual.raycast.com/v1/fallback-commands): type something with no matches, click the settings icon beside the fallback list, and turn it on. Then paste an address into Raycast and pick it from that list.

## Privacy

- **Lookups:** only the address, domain or link you check is sent, to Dotquad's API. In **Look up IP or Domain**, nothing is sent until you press Return. Private and reserved addresses and CIDR ranges are worked out on your computer.
- **This Mac:** the VPN check, local IP, router and DNS servers are read from macOS and never sent to Dotquad.
- **Speed tests:** the data goes to and from Cloudflare's nearest location. Results stay on your Mac.
- **Raycast AI:** when you ask it something, the answer goes to the AI model you chose in Raycast. That can include your public IP or local network.

Dotquad keeps no logs of what you look up, the extension keeps no history, and there's no analytics. See the [privacy policy](https://dotquad.app/privacy/).

Limits are shared with dotquad.app: 30 lookups a minute and 1,000 a day, 4 grades and 6 links a minute, and 20 speed tests a day.

## Data sources

Location by [DB-IP](https://db-ip.com) (CC BY 4.0). Country and network by [IPinfo](https://ipinfo.io) (CC BY-SA 4.0). Time zones by Timezone Boundary Builder (ODbL 1.0).

## Develop

```sh
npm install
npm run dev     # opens the extension in Raycast and rebuilds on every change
npm test
npm run lint
```

## License

The code is MIT licensed. The Dotquad name, logo and icon belong to BinaryNoir Studios and aren't covered by that license.
