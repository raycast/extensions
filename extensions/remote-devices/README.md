# Remote Devices

Connect to computers over **Windows App / RDP**, **RustDesk**, **AnyDesk**, **SSH**, **VNC / Screen Sharing**, and **custom remote URLs** from one Raycast launcher on macOS and Windows.

Use your existing remote desktop clients over your local network or VPN. Each client handles its own connection and sign-in.

![Saved devices with protocol labels, tags, and pins](media/saved-devices.png)

## Quick Start

1. Open **Remote Devices** extension preferences in Raycast and pick the apps you use (for example, **Windows App** for **RDP App**, or leave blank to use your system defaults).
2. Optionally set **.rdp Files Folder** to automatically list existing `.rdp` / `.rdpw` profiles. Non-wildcard hosts from `~/.ssh/config` appear automatically (turn off **SSH Config Hosts** if you prefer not to list them).
3. Run **Add Remote Device** to save a computer with a nickname (like `workstation`), or jump right in with **Connect to Device**.

## Protocol Setup Guides

### RDP (Windows App on macOS / Remote Desktop on Windows)

- **macOS:** Install **Windows App** from the Mac App Store (formerly Microsoft Remote Desktop). In extension preferences, set **RDP App** to **Windows App** so `.rdp` files always open there.
- **Windows:** Leave **RDP App** blank to use the built-in Remote Desktop Connection handler (`mstsc.exe`).
- **Existing `.rdp` / `.rdpw` profiles:** Point **.rdp Files Folder** to the folder containing your `.rdp` files (scanned non-recursively). Each profile appears automatically and launches directly in your chosen app.
- **Ad-hoc hosts:** When you save or launch an RDP device by host/IP without an existing `.rdp` file, the extension writes a clean `.rdp` profile inside its local Raycast support folder with `prompt for credentials:i:1`, `audiomode:i:0`, and `redirectclipboard:i:1`, then hands it off to your RDP app. No passwords are stored.

### RustDesk

- Install RustDesk on macOS or Windows and **open it at least once** so the OS registers the `rustdesk://` link handler.
- **By RustDesk ID:** Enter the 6–12 digit ID (spaces are ignored, so `123 456 789` becomes `123456789`).
- **By direct IP or hostname:** On the remote computer, turn on **Settings > Security > Enable direct IP access** in RustDesk, then enter an IP or hostname (such as `192.168.1.50` or `100.64.0.10`).
- **Link style:** Defaults to `rustdesk://connection/new/<target>`. If your RustDesk client prefers the shorter format, switch **RustDesk Link Style** in preferences to `rustdesk://<target>`.

### AnyDesk

- Install AnyDesk and **open it at least once** so the OS registers the `anydesk:` link handler.
- Enter a 6–12 digit AnyDesk ID (spaces allowed, e.g. `123 456 789`) or an AnyDesk alias (e.g. `office@ad`).
- In **Connect to Device**, direct links such as `anydesk:123456789` or `anydesk:office@ad` work without saving a device first.

### SSH

- Set **SSH / Terminal App** to pick a preferred terminal app that handles `ssh://` links (Terminal, iTerm, Ghostty, etc.), or leave blank for the system default.
- **`~/.ssh/config` discovery:** When **SSH Config Hosts** is enabled (default), non-wildcard `Host` entries are read from `~/.ssh/config` and any `Include` files (read-only). Entries containing `*`, `?`, or `!` are skipped. First-match-wins rules are applied for `HostName`, `User`, and `Port`. SSH launches use the `Host` alias so settings such as `IdentityFile` and `ProxyJump` still apply. RDP, VNC, and RustDesk launches use the resolved `HostName`.
- **Copy SSH Command** is available for devices with a host and a shell-safe username, or with no username set.

### VNC / Screen Sharing

- **macOS built-in Screen Sharing:** Leave **VNC / Screen Sharing App** blank to open `vnc://` links with macOS Screen Sharing. On a target Mac, enable it under **System Settings > General > Sharing > Screen Sharing**.
- **Custom VNC client:** Choose your preferred VNC viewer in **VNC / Screen Sharing App**.

### Custom URLs

Use the **Custom URL** protocol (or pass a URL directly to **Connect to Device**) for other remote tools and web consoles:

| Tool                  | Example URL                                     |
| --------------------- | ----------------------------------------------- |
| Parsec                | `parsec://peer/<id>`                            |
| Moonlight             | `moonlight://<host>`                            |
| TeamViewer            | `teamviewer10://control?device=<id>`            |
| Chrome Remote Desktop | `https://remotedesktop.google.com/access`       |
| Proxmox / Guacamole   | `https://proxmox.local:8006`                    |
| SMB / SFTP            | `smb://nas.local/share` or `sftp://alex@server` |

Unsafe schemes (`javascript:`, `data:`, `vbscript:`, `file:`) are blocked.

## Commands

| Command           | Mode    | What it does                                                                  |
| ----------------- | ------- | ----------------------------------------------------------------------------- |
| Remote Devices    | View    | Search and filter saved devices, `.rdp` profiles, SSH config hosts, & recents |
| Connect to Device | No-view | Quick-connect with an optional protocol override                              |
| Add Remote Device | View    | Save a new computer with one or more connection protocols                     |

### Resolution order for Connect to Device

1. **Saved devices**: exact normalized nickname match
2. **`.rdp` profiles**: filename match (without extension) in **.rdp Files Folder**
3. **`~/.ssh/config` hosts**: exact alias or hostname match (when enabled)
4. **Direct target**: explicit protocol URL (`rustdesk://`, `anydesk:`, `ssh://`, `vnc://`, or safe custom URL), `user@host`, or a bare host/IP/ID when a protocol argument is provided

## Preferences Reference

| Preference               | Type       | Default                          | Description                                                |
| ------------------------ | ---------- | -------------------------------- | ---------------------------------------------------------- |
| RDP App                  | App picker | System default                   | App used to open `.rdp` / `.rdpw` files (e.g. Windows App) |
| .rdp Files Folder        | Directory  | None                             | Optional folder scanned non-recursively for `.rdp` files   |
| SSH / Terminal App       | App picker | System default                   | Optional handler for `ssh://` links                        |
| VNC / Screen Sharing App | App picker | System default                   | Optional handler for `vnc://` links                        |
| SSH Config Hosts         | Checkbox   | Enabled                          | List non-wildcard hosts from `~/.ssh/config` (read-only)   |
| RustDesk Link Style      | Dropdown   | `rustdesk://connection/new/<id>` | URI format passed to RustDesk                              |

## Keyboard Shortcuts

All standard actions use Raycast's built-in cross-platform `Common` shortcuts so bindings match your OS conventions automatically (open the Action Panel with `Cmd + K` on macOS or `Ctrl + K` on Windows to view the exact bindings on your machine):

| Action           | Shortcut                                             |
| ---------------- | ---------------------------------------------------- |
| Add Device       | Raycast `Common.New`                                 |
| Edit Device      | Raycast `Common.Edit`                                |
| Pin / Unpin      | Raycast `Common.Pin`                                 |
| Remove           | Raycast `Common.Remove`                              |
| Clear Recents    | Raycast `Common.RemoveAll`                           |
| Copy Address     | Raycast `Common.Copy`                                |
| Copy Nickname    | Raycast `Common.CopyName`                            |
| Save as Device   | Raycast `Common.Save`                                |
| Refresh Lists    | Raycast `Common.Refresh`                             |
| Copy SSH Command | `Cmd + Opt + S` (macOS) / `Ctrl + Alt + S` (Windows) |

## Privacy & Security

- Saved nicknames, targets, tags, pins, and recent history stay on this computer. Without the Farhop CLI they stay in local Raycast storage. If `farhop-cli` is installed, the extension imports those saved shortcuts and recents into Farhop and then reads and writes them there. Local Raycast storage is kept as a backup and is used again only if that import fails.
- Generated `.rdp` files are written only inside the extension's local Raycast support directory (`rdp-cache/`) with `prompt for credentials:i:1`.
- `~/.ssh/config` and **.rdp Files Folder** are strictly read-only.
- The extension does not request credentials, make network requests, or include analytics. Custom URLs are saved locally with their parameters. Use links without embedded passwords or tokens.

## Troubleshooting

- **A `rustdesk://`, `anydesk:`, or `vnc://` link does nothing:** Launch the target app at least once so macOS or Windows registers its URL scheme.
- **`.rdp` files open in the wrong app:** Set **RDP App** explicitly in extension preferences (on macOS, select **Windows App**).
- **RustDesk direct IP connection fails:** Make sure **Settings > Security > Enable direct IP access** is turned on inside RustDesk on the remote machine, and that both computers can reach each other over LAN or VPN.
- **An SSH host does not show up:** Wildcard entries (`Host *`, `Host dev-*`) and entries with invalid hostnames are intentionally skipped. Hosts from `Include` files are listed when those files can be read. Save anything else directly with **Add Remote Device** if needed.
- **On Windows with a custom `.rdp` folder:** Make sure the directory contains `.rdp` or `.rdpw` files directly (subfolders are not scanned).
- **The `.rdp` folder cannot be read:** Confirm the folder still exists and that Raycast can access it, then refresh the list.
