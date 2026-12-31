<div align="center">

<img src="media/command-icon.png" width="128" alt="Tailscale">

# Tailscale

[![Raycast Store](https://img.shields.io/badge/Raycast-Store-FF6363?style=flat-square&logo=raycast&logoColor=white)](https://www.raycast.com/tailscale/tailscale)

**Connect, switch exit nodes and accounts, and find any device on your tailnet without opening the Tailscale app.**

[Features](#features) • [Requirements](#requirements) • [Quick Start](#quick-start) • [Usage](#usage) • [Troubleshooting](#troubleshooting)

</div>

---

## Features

- **Devices**: search every device on your tailnet, or just your own, copy its IPv4, IPv6 or MagicDNS name, and ping other devices to see the reply path or error. Online devices sort first, and Tailscale SSH hosts are tagged.
- **Exit nodes**: switch to any exit node, including Mullvad locations shown with a country flag, with or without LAN access. Turn it off from the same list.
- **Accounts**: switch between logged-in Tailscale accounts and tailnets.
- **Menu bar**: shows Tailscale's own menu bar icon, dimmed when you're disconnected. Connect or disconnect, switch accounts, browse devices and pick an exit node without leaving it.
- **Run Doctor**: finds the Tailscale CLI, or installs Tailscale for you, then checks that Tailscale is running and connected. Setup errors in the list commands link to it. Run Doctor also opens when Connect, Disconnect, Toggle Connection, Toggle Tailscale DNS or Toggle Shields-Up fails, or when a connection, account or exit-node change from the menu bar fails. Setup problems show up in its checks. Any other error is listed with a Copy Error action.
- **Netcheck and services**: see DERP latencies, NAT and port-mapping details, and the services your tailnet publishes.

---

## Requirements

- [Raycast](https://www.raycast.com/) on macOS
- [Tailscale for Mac](https://tailscale.com/download/mac): the standalone app, the Mac App Store app, or the Homebrew `tailscale` formula. Run Doctor can install it for you.

---

## Quick Start

1. Open Raycast and search for **"Run Doctor"**.
2. If Tailscale isn't installed, press <kbd>↵</kbd> to install it with Homebrew in Terminal; Run Doctor notices when that install finishes. If you download it from Tailscale or the App Store instead, choose **Check Again** (<kbd>⌘</kbd> <kbd>R</kbd>) once it's installed.
3. Log in from the Tailscale app, then open **"My Devices"** to copy a device's address.

---

## Usage

### Commands

| Command | Mode | Description |
| --- | --- | --- |
| All Devices | `view` | Every device in your tailnet, except Mullvad exit nodes |
| My Devices | `view` | Only your own devices |
| Services | `view` | Services in your tailnet, with Open in Browser for web services |
| Switch Account | `view` | Switch between logged-in accounts |
| Exit Node | `view` | Use or turn off an exit node, optionally with LAN access |
| Netcheck | `view` | `tailscale netcheck`, with DERP region details |
| Run Doctor | `view` | Find or install the CLI and check that Tailscale is running and connected |
| Connect | `no-view` | `tailscale up` |
| Disconnect | `no-view` | `tailscale down` |
| Toggle Connection | `no-view` | Connect or disconnect, whichever applies |
| Toggle Tailscale DNS | `no-view` | Turn `accept-dns` on or off |
| Toggle Shields-Up | `no-view` | Block or allow incoming connections to this device (`shields-up`) |
| Status | `no-view` | Shows the connection status as the command's subtitle, refreshed every minute |
| Admin Console | `no-view` | Opens the admin console (configurable for self-hosted control servers) |
| Menu Bar Tailscale | `menu-bar` | Status, connect and disconnect, accounts, devices and exit nodes |

### Widgets

| Widget | Description |
| --- | --- |
| Tailscale Status | Connected or disconnected, with optional hostname, IP, exit node, tailnet name, online device count and health warnings. Connect, Disconnect, copy and Open My Devices actions |
| Tailscale Devices | Your tailnet's other devices, online first, with a status dot and Tailscale IP. Copy IP Address and Copy MagicDNS Name actions |

### Actions

| Action | Shortcut | Description |
| --- | --- | --- |
| Copy IPv4 | `↵` | Copy a device's Tailscale IPv4 address |
| Copy MagicDNS | | Copy a device's MagicDNS name |
| Copy IPv6 | | Copy a device's Tailscale IPv6 address |
| Ping | `⌘ ⇧ P` | Ping a device and show the reply path in a toast, or the error with Try Again and Copy Error |
| Run Doctor | `↵` | When a list shows a setup error, open Run Doctor |
| Try Again / Check Again | `⌘ R` | Reload after fixing a problem |
| Copy Error | `⌘ ⇧ C` | Copy the full error message |

### Preferences

| Preference | Values | Default |
| --- | --- | --- |
| Tailscale CLI Path | path | empty: found automatically |
| Buffer size for parsing CLI output | megabytes | 10 |
| Debug Logging | checkbox | off |
| Admin Console URL (Admin Console) | URL | `https://login.tailscale.com/admin/machines` |
| Show Hostname, IP Address, Tailnet Name (Status, Menu Bar) | checkboxes | on for Status, off for Menu Bar |
| Menu Bar Icon (Menu Bar) | Tailscale Menu Bar Icon, Tailscale App Icon, Green Status Dot, Link Emoji | Tailscale Menu Bar Icon |

---

## Troubleshooting

When the CLI Path preference is empty, the extension looks for the Tailscale CLI in this order:

1. `/Applications/Tailscale.app/Contents/MacOS/Tailscale`
2. `~/Applications/Tailscale.app/Contents/MacOS/Tailscale`
3. `/opt/homebrew/bin/tailscale`
4. `/usr/local/bin/tailscale` (the app's "Add to PATH" command, or Homebrew on Intel)

Set **Tailscale CLI Path** only if yours lives somewhere else. If something still looks wrong, open **Run Doctor**, choose **Copy Doctor Report**, and include it in your issue. The report lists the CLI path, Tailscale's state and any warnings Tailscale reports, but not your device addresses or tailnet name. Read it before you post it, because a warning can mention a device. Turning on **Debug Logging** adds detail to the console.

---

## Tech Stack

| Package | Role |
| --- | --- |
| `@raycast/api` | The Raycast extension API |
| `@raycast/utils` | `usePromise`, failure toasts, AppleScript |
| `@chrismessina/raycast-logger` | Console logging with secrets redacted; Debug Logging adds detail and timings |
