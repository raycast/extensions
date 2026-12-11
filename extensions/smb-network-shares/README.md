# Network Shares

Discover, configure, mount, and browse SMB network shares from Raycast on macOS. Network Shares supports multiple servers, remembers each server's addresses and selected shares, and uses macOS for SMB authentication.

## Features

- Discover SMB servers advertised on the local network with Bonjour.
- Add servers manually by hostname or IP address, including remote or VPN addresses.
- Save multiple servers and select which shares to manage on each one.
- Mount and unmount one server or all configured shares with progress feedback.
- Browse folders in a mounted share from Raycast, or reveal them in Finder.
- See server reachability, connection address, mounted shares, and available space in **Shares Status**.
- Use the optional **Menu Bar** command for quick access to configured shares.
- Optionally sync non-secret server configuration through a user-selected folder.

## Getting started

1. Install **Network Shares** from the Raycast Store.
2. Run **Setup Network Shares**.
3. Choose a discovered server or add one manually, then select the shares to save.
4. Mount the saved shares from **Mount All Shares**, **Mount Shares**, or the menu bar.

Bonjour discovery works on the local network. To connect remotely, add a reachable hostname or IP address as the server's primary or alternate address. The remote network must permit SMB traffic on TCP port 445.

The first connection may cause macOS to request SMB sign-in. Enter the server credentials in the macOS prompt and choose to save them in your login Keychain if you want macOS to reuse them. Network Shares does not store passwords.

## Configuration and privacy

Server names, addresses, selected shares, and usernames are stored in Raycast's local extension storage. The optional **Config Folder** preference can keep a `config.json` copy in a folder you choose. This file does not contain passwords. If you sync it between Macs, configure the same folder on each Mac; Keychain credentials are managed separately by macOS on each device.

Network Shares checks saved server addresses to determine reachability and uses SMB to mount shares. Bonjour discovery is limited to the local network. Alternate addresses can be enabled or disabled in extension preferences.

## Troubleshooting

- **No servers appear:** Confirm the Mac and server are on the same local network, SMB file sharing is enabled on the server, and Bonjour discovery is allowed by the network.
- **A server appears but shares do not load:** Check the address and TCP port 445 reachability. Try connecting through Finder's **Go → Connect to Server** to complete macOS authentication, then retry in Network Shares.
- **Repeated sign-in prompts:** Confirm the correct account and choose to save the password in the macOS login Keychain.
- **Remote connection fails:** Confirm the VPN is connected and permits SMB traffic to the server's address.
- **Configuration does not appear on another Mac:** Check the **Config Folder** preference and confirm the folder has finished syncing. Passwords are not included in the synced config.

## Commands

- **Setup Network Shares:** Discover servers and choose the shares to save.
- **Mount All Shares:** Mount every configured share.
- **Mount Shares:** Choose a server and mount its shares.
- **Search Shares:** Find, mount, unmount, or browse a configured share.
- **Shares Status:** Check server reachability, mounted shares, and available space.
- **Unmount All Shares:** Unmount configured shares.
- **Menu Bar:** Quickly manage configured shares from the macOS menu bar.

## License

MIT
