# Subspace

Raycast commands for Subspace, a native macOS remote desktop client for VNC (Apple Screen Sharing) and RDP.

## Commands

- **Search Hosts**: search your saved Subspace hosts by name, address or group. Connect, connect view only, wake (hosts with a MAC address), edit in Subspace or copy the address. **Create Quicklink** (Cmd+Shift+L) saves a host as a Raycast quicklink, so you can connect by typing its name in Raycast's root search, or give it an alias or hotkey.
- **Quick Connect**: connect to an address that is not saved, for example `mac.local`, `vnc://mac.local:5901` or `rdp://server`. Subspace asks before it connects and can save the host.
- **Add Host**: fill in a new host. Subspace opens its host editor with the details, and you save it there.
- **Sessions in Menu Bar**: the number of open sessions in the menu bar, with Show Window and Disconnect for each one.

## Requirements

- Subspace 0.1.2 or later: `brew install --cask tarikkavaz/tap/subspace`
- The first time a command reads your hosts, macOS asks whether Raycast may control Subspace. Allow it. If you said no, turn Subspace on under Raycast in System Settings > Privacy & Security > Automation.

## Privacy

The extension reads host names, addresses and groups from Subspace. Passwords and usernames stay in Subspace and are never passed to Raycast.
