# Freebox

Monitor and manage your Freebox Server in Raycast on macOS. The interface is in French. You can also search for commands by their English names.

## Pair your Mac

1. Connect to your home network. In extension preferences, enter a trusted HTTPS address or explicitly allow local HTTP as described below. Then run **Authorize Freebox**.
2. Check the server address, press Enter and approve **Raycast Freebox** on the Server display within two minutes. Keep the Raycast window open.
3. Open **Connection Details**. If an action is denied, check application permissions in Freebox OS. Grant only the settings and download permissions you need.

For encrypted transport, enter the full HTTPS origin with its port and a trusted certificate in **Freebox Address** (*Adresse de la Freebox*). Certificate checks stay enabled. The default local address `mafreebox.freebox.fr` uses HTTP, which is blocked until you enable **Autoriser le HTTP local**. This opt-in also applies to previously paired devices and manually supplied tokens. Only enable it on a trusted LAN. Pairing tokens, session tokens and guest Wi-Fi keys can be read by anyone observing HTTP traffic.

The extension stores the pairing token locally in Raycast for that server. An existing **App Token** (*Jeton d’application*) for `com.raycast.freebox` takes precedence. Clear this preference before pairing again. Revoke access in Freebox OS if you no longer use this Mac.

## Raycast widget

Open **Manage Widgets** in Raycast and add **Aperçu Freebox** to root search. It shows the Internet connection state and current download and upload rates. Open the widget’s actions to view connection details, refresh, or pair your Mac. Raycast refreshes the widget every minute in the background. Live readings update every five seconds while visible.

![Freebox widget in Raycast Root Search showing Internet status and transfer rates](media/freebox-widget.png)

## Commands

[View the Freebox commands in Raycast search](media/freebox-commands.png)

| Command | What it does |
| --- | --- |
| Connection Details | Shows Internet state and traffic every five seconds while online. Press ⌘R to refresh firmware, uptime, temperatures and the last 24 hours of hourly traffic peaks. |
| Connection Status | Shows download and upload in decimal kilobytes (ko/s) or megabytes (Mo/s) per second in the menu bar, refreshed every minute. Enable the command in Raycast if hidden. |
| Network Devices | Searches active devices on the main LAN by name or address. Press Enter to copy the first IP or ⌘K to choose another. |
| Wi-Fi | Enables or disables Wi-Fi after confirmation. Use Ethernet to avoid losing access. |
| Downloads | Lists transfers. Pause or resume eligible tasks, or press ⌘N to add an HTTP(S) URL. |
| Restart Freebox | Confirms before requesting a Server restart. Raycast checks for an interruption and subsequent recovery up to 60 times and displays the result in a HUD. |

For a guest QR code, [create a temporary Internet-only key in the Free app](https://assistance.free.fr/articles/1923). In **Wi-Fi**, choose **Guest Wi-Fi QR Code** (*Code QR du Wi-Fi invité*) and enter the network name and key or select an existing key if available. Check the key’s permissions before sharing. The QR code is generated locally and grants the same access as the supplied key.

Features depend on firmware, hardware and permissions. Missing history or sensors do not prevent viewing Internet status. Restart temporarily interrupts service for everyone. It does not power on an unplugged Server.
