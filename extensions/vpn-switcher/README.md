# VPN Switcher

A Raycast extension that connects to the fastest Proton VPN or NordVPN server in any country, in under a second, without opening either app.

Unofficial: not made by or affiliated with Proton AG or Nord Security.

## Commands

- **Connect VPN**: countries, most used first, then A to Z, each with its ping (and its load when it's over 80%).
- **Quick Connect VPN**: the fastest server in your last country, or off if you're connected. Give it a hotkey.
- **VPN Menu Bar**: the current country's flag, your recent countries, and Disconnect.
- **Switch Server**: in Connect VPN or the menu bar (⌘]), move to the fastest other server in the same country when yours is slow or full.

Every connect pings the country's best servers and takes the one with the lowest ping from your Mac among those under 80% load: Proton's 8 best by its score, which weighs load, or Nord's 24 least loaded, one city at a time. A server that drops ping is timed by a TCP connect instead.

With NordVPN, a connect first reuses a server in the country your key connected to in the last 12 hours, while it's under 80% load. NordVPN ties a key to each server it connects to for hours and refuses new ones once it holds about 10, counting every device that uses the key.

## Providers

Pick **Proton VPN** or **NordVPN** in the extension's preferences (**VPN Provider**). Each needs its setup once; after that you can switch back and forth freely, since each keeps its own key.

## Setup

Open **Connect VPN** and follow the checklist.

Proton VPN:

1. **Proton VPN app**: install it and sign in once. The extension reads its server list and loads, so it never sees your Proton password.
2. **WireGuard key**: on [Proton's WireGuard page](https://account.proton.me/vpn/WireGuard), name a key, click Create, then Download. The extension finds it in Downloads.
3. **Install VPN helper**: one macOS password prompt. It also installs `wireguard-tools` with Homebrew if needed.

NordVPN:

1. **Access token**: on the [manual setup page in Nord Account](https://my.nordaccount.com/dashboard/nordvpn/manual-configuration/), generate a token and paste it into the extension. It trades the token for your NordLynx (WireGuard) key once, and keeps only the key. The NordVPN app isn't needed, except once for a new account: Nord's servers ignore the key until it has made one NordLynx connection.
2. **Install VPN helper**: as above, one password prompt.

A paid plan is needed: Proton's WireGuard configs and most of its countries need one, and NordVPN needs an active subscription.

## How it works

- **Server choice**: Proton's is the same as the Proton app's. The lowest-scored server that's online and in your plan, skipping Secure Core and Tor servers. Loads and scores come from the Proton VPN app's last download, so opening the app now and then keeps them current. NordVPN's comes from NordVPN's public server list, downloaded at most every 10 minutes: its standard servers (no Double VPN, Onion or Dedicated IP), least loaded first. Your Mac's region (Language & Region settings) is offered as the fastest country.
- **Tunnel**: WireGuard (`wireguard-go`), with all IPv4 and IPv6 traffic routed through it. Switching countries swaps the server in place, and if the new server doesn't answer, you stay on the one you had. NordVPN doesn't carry IPv6, so IPv6 is blocked rather than leaked.
- **DNS**: the provider's DNS (Proton's with your NetShield setting) is set as a temporary system setting. Disconnecting, a crash or a restart can never leave your Mac without working DNS.

## Security

The helper runs as root without a password prompt, so it is kept narrow:

- It accepts only a server IP address, public key and provider name, all validated.
- It runs only macOS's own tools and root-owned copies of `wg` and `wireguard-go` in `/usr/local/libexec/vpn-switcher`, never anything your user account can modify.
- Your private keys are stored in `/etc/vpn-switcher`, one file per provider, readable by root only, after their values are checked (base64 key, IP addresses only). A downloaded Proton config is deleted; a NordVPN access token is never stored.
- Like any VPN switch, it lets programs running as you choose the VPN server. Those programs can already change your DNS and proxy settings without a password, so this gives them nothing new.

To uninstall: `sudo rm -rf /usr/local/libexec/vpn-switcher /etc/vpn-switcher /etc/sudoers.d/vpn-switcher-raycast`

## Credits

Flags in the menu bar icon: [flag-icons](https://github.com/lipis/flag-icons) by Panayiotis Lipiridis, MIT license.
