# WhatIsMyIPer

See your public IP address and look up any IP, ASN, DNS record or WHOIS entry from Raycast, using the free [whatismyiper.com](https://whatismyiper.com) API.

## Commands

| Command                          | What it does                                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| My IP Address                    | Your public IPv4 and IPv6 address side by side, with location, network (ASN), and Tor exit, iCloud Private Relay and VPN or datacenter list checks |
| Copy IP Address                  | Copies your public IP address to the clipboard                                                                                                     |
| IP Lookup                        | Location, network, reverse DNS and privacy list matches for any IP address. Type a host name or paste a URL and it is resolved first               |
| ASN Lookup                       | Name, country, address counts and announced prefixes of an autonomous system (`13335` or `AS13335`)                                                |
| DNS Lookup                       | A, AAAA, MX, TXT, NS, SOA, CAA and other records through Cloudflare, Google or Quad9, with the DNSSEC flag                                         |
| WHOIS Lookup                     | Registry, network name and abuse contact for an IP address or ASN, from RDAP                                                                       |
| Show IP in Menu Bar (macOS only) | Keeps your IP address in the menu bar; click an address to copy it                                                                                 |

Every result has an action to open the full report on whatismyiper.com.

## Setup

None. The extension works without an account or key.

Without a key you share the anonymous limit of 60 requests a minute per IP address. If you hit it, get a free API key (50,000 requests a month) at [whatismyiper.com/api](https://whatismyiper.com/api) and paste it into the extension's **API Key** preference.

## How to read the results

- **Not checked** means the data source was missing or out of date. It never means "no".
- **VPN or Datacenter List** shows "Listed" or "No match or not checked". The API does not report a miss on this list as "no", because a miss is not proof. "Listed" means the address is on the X4BNet VPN and datacenter lists. That can be a VPN exit or an ordinary hosting range, so it does not prove a VPN.
- City-level location from free databases is approximate.

## Data and privacy

Lookups go to `https://whatismyiper.com/api` and nowhere else. The extension has no analytics. Data comes from DB-IP Lite (CC BY 4.0), IPinfo Lite (CC BY-SA 4.0), the Tor Project exit list, Apple's iCloud Private Relay egress ranges and the X4BNet lists (MIT). See the [privacy policy](https://whatismyiper.com/privacy) and [data sources](https://whatismyiper.com/attribution).
