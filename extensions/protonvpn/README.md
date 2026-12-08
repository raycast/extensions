# Proton VPN for Raycast

Connect to the fastest Proton VPN server in any country, in under a second, without opening the Proton app.

Unofficial: not made by or affiliated with Proton AG.

## Commands

- **Connect VPN**: countries, most used first, each with its fastest server and load.
- **Quick Connect VPN**: the fastest server in your last country, or off if you're connected. Give it a hotkey.
- **VPN Menu Bar**: the current country's flag, your recent countries, and Disconnect.
- **Switch Server**: in Connect VPN or the menu bar (⌘]), move to the fastest other server in the same country when yours is slow or full.

Every connect pings the country's 8 best servers by Proton's score, which weighs load, and takes the one with the lowest ping from your Mac.

## Setup

Open **Connect VPN** and follow the checklist:

1. **Proton VPN app**: install it and sign in once. The extension reads its server list and loads, so it never sees your Proton password.
2. **WireGuard key**: on [Proton's WireGuard page](https://account.proton.me/vpn/WireGuard), name a key, click Create, then Download. The extension finds it in Downloads.
3. **Install VPN helper**: one macOS password prompt. It also installs `wireguard-tools` with Homebrew if needed.

A paid Proton VPN plan is needed for WireGuard configs and most countries.

## How it works

- **Server choice**: the same as Proton's. The lowest-scored server that's online and in your plan, skipping Secure Core and Tor servers. Loads and scores come from the Proton VPN app's last download, so opening the app now and then keeps them current.
- **Tunnel**: WireGuard (`wireguard-go`), with all IPv4 and IPv6 traffic routed through it. Switching countries swaps the server in place.
- **DNS**: Proton's DNS (with your NetShield setting) is set as a temporary system setting. Disconnecting, a crash or a restart can never leave your Mac without working DNS.

## Security

The helper runs as root without a password prompt, so it is kept narrow:

- It accepts only a server IP address and public key, both validated.
- It runs only macOS's own tools and root-owned copies of `wg` and `wireguard-go` in `/usr/local/libexec/protonvpn`, never anything your user account can modify.
- Your private key is stored in `/etc/protonvpn`, readable by root only, after its values are checked (base64 key, IP addresses only). The downloaded config is deleted.
- Like any VPN switch, it lets programs running as you choose the VPN server. Those programs can already change your DNS and proxy settings without a password, so this gives them nothing new.

To uninstall: `sudo rm -rf /usr/local/libexec/protonvpn /etc/protonvpn /etc/sudoers.d/protonvpn-raycast`

## Credits

Flags in the menu bar icon: [flag-icons](https://github.com/lipis/flag-icons) by Panayiotis Lipiridis, MIT license.
