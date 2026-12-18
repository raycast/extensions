# Freebox

Monitor and manage your Freebox Server in Raycast on macOS.

## Pair your Mac

1. Connect to your home network. In Raycast, run **Authorize Freebox**.
2. Check the server address, press Enter and approve **Raycast Freebox** on the Server display within two minutes. Keep the Raycast window open.
3. Open **Connection Details**. If an action is denied, check application permissions in Freebox OS. Grant only the settings and download permissions you need.

The default address is `http://mafreebox.freebox.fr`. HTTP exposes pairing and session tokens to anyone able to observe that traffic. Use it only on a trusted LAN. For encrypted transport, enter the full HTTPS origin with its port and a trusted certificate in **Freebox Address** before pairing. Certificate checks stay enabled.

The extension stores the pairing token locally in Raycast for that server. An existing **App Token** for `com.raycast.freebox` takes precedence. Clear this preference before pairing again. Revoke access in Freebox OS if you no longer use this Mac.

## Commands

| Command | What it does |
| --- | --- |
| Connection Details | Shows Internet state and traffic every five seconds while online. Press ⌘R to refresh firmware, uptime, temperatures and the last 24 hours of hourly traffic peaks. |
| Connection Status | Shows download and upload in Mbit/s in the menu bar, refreshed every minute. Enable the command in Raycast if hidden. |
| Network Devices | Searches active devices on the main LAN by name or address. Press Enter to copy the first IP or ⌘K to choose another. |
| Wi-Fi | Enables or disables Wi-Fi after confirmation. Use Ethernet to avoid losing access. |
| Downloads | Lists transfers. Pause or resume eligible tasks, or press ⌘N to add an HTTP(S) URL. |
| Restart Freebox | Confirms before requesting a Server restart. Raycast checks for an interruption and subsequent recovery up to 60 times and displays the result in a HUD. |

For a guest QR code, [create a temporary Internet-only key in the Free app](https://assistance.free.fr/articles/1923). In **Wi-Fi**, choose **Guest Wi-Fi QR Code** and enter the network name and key or select an existing key if available. Check the key’s permissions before sharing. The QR code is generated locally and grants the same access as the supplied key.

Features depend on firmware, hardware and permissions. Missing history or sensors do not prevent viewing Internet status. Restart temporarily interrupts service for everyone. It does not power on an unplugged Server.

## Development

Use Node.js 22.22.2 or newer. From this directory run `npm ci`, `npm test`, `npm run lint` and `npm run build`. Run `npm run dev` to load the extension into Raycast.

Tests simulate the [Freebox OS API](https://dev.freebox.fr/sdk/os/). For a non-disruptive smoke test, pair locally, compare status and IPs with Freebox OS, refresh the dashboard and cancel the Wi-Fi and restart confirmations. Use dummy credentials to preview a QR code.
