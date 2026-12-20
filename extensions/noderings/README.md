# NodeRings

Manage your [NodeRings](https://noderings.com) domains, Free GeoDNS zones, and VPS instances directly from Raycast on macOS and Windows.

NodeRings is a marketplace for VPS providers, founded in 2025, with integrated domain registration and Free GeoDNS.

## Commands

- **Search Domains & TLD Pricing**: Browse public TLD pricing (registration, renewal, transfer, and WHOIS privacy) right away with no API token required. Add an API token to check live domain availability directly from Raycast.
- **Manage Free GeoDNS**: View your hosted DNS zones, check assigned nameservers and delegation status, create or delete zones, and add or remove DNS records (A, AAAA, CNAME, ALIAS, MX, TXT, SRV, CAA, NS) as well as inspect GeoDNS records.
- **Manage VPS Instances**: List your VPS instances, inspect IPv4/IPv6 addresses, vCPU/RAM/storage specs, provider, and region, copy SSH commands, open the NodeRings Console or Web VNC, and start, stop, or restart instances.

## Setup

1. Install the extension from the Raycast Store.
2. Public TLD pricing works immediately without any configuration.
3. For live domain availability checks, Free GeoDNS management, and VPS instance controls, create an API token in your NodeRings account and paste it into the **API Token** extension preference.
4. Optionally set **Organization ID** if your token can access multiple organizations, or override **API Base URL** (defaults to `https://api.noderings.com`).
