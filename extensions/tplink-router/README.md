# TP-Link Router

Check and control a TP-Link Archer router from Raycast: every page of its web interface, the internet status, connected devices, Wi-Fi and a reboot that tells you when the router is back.

## Setup

1. Open any command. Raycast asks for the extension preferences.
2. **Router Address**: the address you open the router's web interface at, usually `192.168.0.1` (or `tplinkwifi.net`). Add `https://` if you turned on HTTPS management.
3. **Password**: the local admin password you type on the router's login page. A TP-Link ID login doesn't work here.
4. **Username**: leave it as `admin` unless your router asks for a user name.

The router allows one admin session at a time. Commands sign in when you open them, which signs out a browser that's using the web interface. The menu bar, the widget and background refreshes never do: while you're signed in to the web interface, they show "In Use" and wait.

## Supported routers

Archer routers with the classic web interface (the one at `/webpages/index.html`), on both the older encrypted login and the newer 1.11+ firmware login. These include the Archer A6, A7, A9, A10, C6, C7, C8, C9, C80, AX10, AX20, AX21, AX23, AX50, AX55, AX73 and others. Deco mesh systems and 4G/LTE (MR) routers use a different interface and aren't supported.

Not every router has every feature. Settings a router doesn't offer are left out.

## Commands

| Command | What it does |
|---|---|
| Admin Panel | The router's Advanced menu on one page, with the same names and order. Each row opens its page (marked ›). Under **Show Expanded on Admin Panel** in the preferences, pick menus to show expanded, with every setting and its value at a glance. |
| Status | Internet, Wireless, LAN, Guest Network, Clients and Performance, like the panel's Status page. Rows changed on another page have a pencil: ⌘E opens that page. |
| Network, Wireless, Security, NAT Forwarding, VPN Server, System Tools | Open one menu, expanded. |
| Reboot Router | Restarts the router, after a confirmation you can turn off in the preferences, then tells you when it's back and whether the internet is online. |
| Router Menu Bar | The TP-Link logo in the menu bar, with "Offline" next to it when the internet is down. The menu shows the internet status, public IP, gateway and DNS, online devices with their speeds, Wi-Fi networks (click a main network to copy its password, a guest network to turn it on or off), router load and ports. Refreshes every 5 minutes. |

### Menus

| Menu | Pages |
|---|---|
| Status | Internet, Wireless, LAN, Guest Network, Clients (every device with IP, MAC, speed and online time; reserve an address or block a device), Performance |
| Network | Internet (Dynamic IP, Static IP, PPPoE, L2TP, PPTP), LAN, IPv6, IPTV/VLAN, DHCP Server, Dynamic DNS, Advanced Routing, Operation Mode |
| Wireless | Wireless Settings, Guest Network, WPS, Wireless Schedule (with time slots), TxBF/MU-MIMO, Statistics, OneMesh |
| Security | Firewall and DoS protection, Access Control, IP & MAC Binding, Parental Controls (profiles with devices, blocked websites, time limits and bedtime) |
| NAT Forwarding | ALG, Virtual Servers (port forwarding), Port Triggering, DMZ, UPnP, QoS |
| VPN Server | OpenVPN (certificate and config file), PPTP VPN, VPN Connections |
| System Tools | Time Settings, LED Control, Diagnostics (ping, traceroute), Firmware Upgrade (online or from a file), Backup & Restore (and factory reset), Reboot Schedule, Administration (and admin password), System Log, Statistics, System Parameters, CWMP |

On each page, toggles switch with ⌘T and values with a pencil open a small form. Hover the ⓘ icon for what a setting does. Lists with entries you can change (routes, bindings, triggers, profiles, accounts) take ⌘N, ⌘E and ⌃X.

Changes that can cut devices off or restart the router ask first. After a restart (reboot, restore, firmware, factory reset, operation mode, NAT boost) the extension tells you when the router is back.

## Widget

**TP-Link Router** shows the public IP, Wi-Fi names, router load, connected devices by type, the busiest device and the DNS servers. Click a row to copy its value or open its page. Its settings pick what each of the six rows shows.

## AI tools

Raycast AI can read the router status and connected devices, turn a Wi-Fi network on or off, pause the internet for a Parental Controls profile, and reboot the router. Changes ask for confirmation.

## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| Copy value, IP address, network name or password | ⌘⇧C |
| Copy Name | ⌘⌥C |
| Copy MAC Address | ⌘⇧M |
| Turn On / Off | ⌘T |
| Edit (or open the page where a Status value is changed) | ⌘E |
| New Reservation, New Rule, Add Entry, Block Device by MAC Address | ⌘N |
| Delete Reservation, Delete Rule, Delete Entry, Unblock Device | ⌃X |
| Clear a list (System Log, Statistics) | ⌃⇧X |
| Reserve IP Address | ⌘⇧D |
| Block Device | ⌘B |
| Switch Access Control Mode | ⌘M |
| Move Section up / Move Section Down | ⌘⌥↑ / ⌘⌥↓ |
| Reboot Router | ⌘⇧R |
| Open Web Interface | ⌘O |
| Refresh | ⌘R |

## Credits

The login and request protocol is ported from the MIT-licensed [tplinkrouterc6u](https://github.com/AlexandrErohin/TP-Link-Archer-C6U) Python library by Alexandr Erohin.

TP-Link and Archer are trademarks of TP-Link. This extension isn't affiliated with or endorsed by TP-Link.
