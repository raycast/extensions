# Radar - Wi-Fi Manager

Manage macOS Wi-Fi networks directly from Raycast: view saved and nearby networks, connect or switch between saved networks, disconnect, forget saved networks, and toggle Wi-Fi power.

## How Connected-Network Detection Works on macOS

Modern macOS releases restrict `CWInterface.ssid()` for command-line tools invoked by extensions (`/usr/bin/osascript`), so macOS hides the currently connected network's name from the subprocess even when nearby scan results and saved profiles are readable.

Radar handles this safely without requiring external tools:

- When macOS provides an authoritative connected SSID, Radar highlights that saved network as **Connected**.
- When macOS hides `CWInterface.ssid()`, Radar promotes a saved network only when it is the **sole distinct saved SSID** among scanned access points matching the active channel, security, and `±6 dBm` RSSI; otherwise it displays a **Connected Network** row at the top with the subtitle **Name hidden by macOS** and **Disconnect** as its primary action.

## Permissions & Native Dialogs

- **Forgetting a network** invokes `networksetup -removepreferredwirelessnetwork` via macOS's native administrator authentication prompt (Touch ID or password) after a Raycast confirmation alert.
- **Joining a new secured network** opens **System Settings → Wi-Fi** so you enter credentials directly through macOS's native UI. Radar never accesses Keychain and never reads, stores, or displays Wi-Fi passwords.

## Network Nicknames

You can give any network a custom local display nickname using **Set Nickname** / **Edit Nickname** (`⌘E`):

- **Stored locally:** Nicknames are saved in Raycast's local storage (`LocalStorage`) on your Mac and never leave your machine.
- **Original name hidden until reset:** When a network has a nickname, its original SSID is hidden from the row title, subtitle, and search keywords until you reset it.
- **Display-only:** Nicknames never modify macOS Wi-Fi profiles or system settings. Connecting, disconnecting, and forgetting always use the real SSID.
- **Kept across Forget:** Forgetting a saved network removes it from macOS's preferred list while keeping its local nickname, so your nickname reappears automatically if you rejoin later.
- **Resetting:** Use **Reset Nickname** (shown whenever a network has a nickname) or save the real SSID in the nickname form to restore the original network name.

## Preferences

- **Refresh Interval**: Controls how often **Available Networks** automatically scans for nearby networks (default: 10 seconds). Press `⌘R` at any time for a manual refresh.
