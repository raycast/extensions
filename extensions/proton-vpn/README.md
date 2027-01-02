# Controls for Proton VPN

Connect to Proton VPN, browse servers and check your tunnel without leaving Raycast. This community extension is not affiliated with Proton AG.

## Before you install

- **You need a Proton account.** The free plan covers Connection Status, Quick Connect, Disconnect and Toggle VPN. Reconnect, Manage NetShield, Secure Core and connecting from Search Servers or Favorites need a paid plan. See [Proton VPN pricing](https://protonvpn.com/pricing).
- **You need the unofficial CLI.** The extension controls [Steve Lacey’s Proton VPN CLI for macOS](https://github.com/stevelacey/proton-vpn-cli-macos), a separate [GPL-3.0-or-later](https://github.com/stevelacey/proton-vpn-cli-macos/blob/1.2.9/LICENSE) project installed with Homebrew. It doesn’t control the official Proton VPN app or show its connection.
- **You need an Apple silicon Mac** for a new installation of the CLI.
- **The CLI’s setup needs administrator access.** It installs a root-owned helper and a persistent sudo rule that lets processes under your Mac account run the helper without a password.
- **Check your DNS settings first.** The CLI can clear a service’s entire DNS list if it contains the tunnel’s IPv4 resolver. Save any manual DNS addresses before connecting, especially if you use another VPN. Raycast asks for confirmation when it detects this risk before a change.
- **CLI crash reporting is on by default.** Reports go to the CLI maintainer’s Sentry project and can include sensitive diagnostic data. You can turn reporting off during setup.

Review the [CLI source](https://github.com/stevelacey/proton-vpn-cli-macos) and [Proton’s terms](https://proton.me/legal/terms) before continuing.

## Setup

Open **Set up Proton VPN** and follow the next step it shows. Press **⌘R** after each one.

1. **Homebrew.** If it’s missing, install it from [brew.sh](https://brew.sh).
2. **Apple’s Command Line Tools.** Homebrew needs them to install the CLI. If they’re missing, choose **Get Apple Command Line Tools** and approve the installation in macOS.
3. **The CLI.** Review the [Homebrew formula](https://github.com/stevelacey/homebrew-tap/blob/main/Formula/proton-vpn-cli.rb), then choose **Install with Homebrew** or copy the command.
4. **The helper.** Copy the setup command and run it in a new Terminal window from your home folder. Enter your Mac password, Proton login and any two-factor code only there. If you still need to sign in, **Copy Sign-In Help Command** shows the CLI’s instructions when you run it in Terminal.
5. **Crash reports.** To turn reports off, disconnect first. Copy the command under **Crash Reporting** and run it in Terminal.

Quit the official Proton VPN app before connecting. Setup checks local files and can’t confirm that your sign-in is still valid.

## Updates

Disconnect before updating. Run `brew upgrade stevelacey/tap/proton-vpn-cli` in Terminal, then refresh **Set up Proton VPN**. After WireGuard updates, run the CLI’s setup again to refresh the helper’s copies of the tools. If the helper differs unexpectedly, review the installed files and recent Homebrew updates before granting administrator access.

## Commands

- **Connection Status** shows the CLI’s tunnel, server, route and settings, with actions for everything below.
- **Quick Connect** connects to the fastest server available to you. It leaves an existing connection alone.
- **Disconnect** ends the CLI’s tunnel.
- **Toggle VPN** connects or disconnects, depending on the current state. It stops if the state is dropped, changing or unknown.
- **Reconnect** starts a new session on the same server. It never picks a substitute.
- **Search Servers** browses countries, cities and servers. Press **Return** to browse and **⌘Return** to connect to a country or city.
- **Favorites** lists saved locations, servers, and Secure Core routes. Press **Return** to connect to an available favorite or review a switch.
- **Connect to Favorite** uses the destination you marked **Set as Default** in Favorites. If it’s missing or unavailable, the command stops. You can assign it a hotkey in Raycast Settings.
- **Secure Core** connects through an entry country and an exit country on the exact server you choose.
- **Manage NetShield** changes the saved protection level for malware, ads, trackers and adult content.
- **Set up Proton VPN** checks your installation and shows the next step.

Keep Raycast open while a connection changes. The extension checks the resulting server and route before it reports success.

## Favorites

Press **⌘⇧F** in **Search Servers** or **Secure Core** to save or remove the selected destination. You can also save the current server, city, country, or Secure Core route from **Connection Status**. Saving a favorite leaves your connection unchanged.

- **Country or city** lets the CLI choose the server. If a city name matches more than one location, choose an exact server instead.
- **Server** saves the exact ID and location. If the server becomes unavailable, it stays in Favorites. Raycast won’t request a substitute.
- **Secure Core route** saves the entry and exit countries. Unless you’re already on that route, Raycast proposes the eligible server with the lowest known cached load and asks you to confirm the server and both countries. To pin the exact server instead, use the action with its server ID.

In **Favorites**, press **⌘K** to rename a favorite, change its position within its section, or choose **Set as Default**. Removing the default leaves it unset. **Quick Connect** stays independent. Raycast stores the destinations, custom names, order, and default locally on this Mac.

## Privacy and connection checks

The extension has no analytics. It never requests credentials, reads Keychain items or runs privileged setup. The CLI stores your sign-in in the macOS login Keychain and uses it when contacting Proton.

Alongside favorites, the extension stores a local server directory cache, a change marker and fingerprints used to check DNS recovery. Connection Status can display your public IP. Hide it before sharing screenshots.

- **Status comes from files on your Mac.** It shows what the CLI reports. It doesn’t test your traffic, your current public IP or NetShield filtering.
- **Server load can be out of date.** The list comes from the CLI’s cache. Quick Connect can refresh it.
- **The CLI can reconnect on its own.** A macOS LaunchAgent watches the tunnel until you disconnect. After a drop it can choose a different server, even if you connected to a specific server from Favorites. [CLI 1.2.9](https://github.com/stevelacey/proton-vpn-cli-macos/issues/2) tries to preserve both Secure Core countries. Older versions or incomplete server data can lead to a different entry country or a regular connection. Check **Connection Status** after a drop.
- **Other VPNs are separate.** “Disconnected” means the CLI has no tunnel. Another VPN may still be on.
- **NetShield needs Proton DNS.** You can’t change it while custom DNS is on in the CLI.

## Troubleshooting

### Websites don’t load after disconnecting

The CLI can leave Proton’s DNS servers set after a switch or automatic reconnect. If another VPN is active, check whether it uses those addresses before changing anything. Open **Connection Status** and select the warning under **Needs Attention**.

- **Restore Automatic DNS** appears for up to an hour after a disconnect, when the extension can confirm your original settings. It lists the services that previously used automatic DNS and asks before removing one or both Proton addresses. After an automatic reconnect, the extension also checks that the same CLI watcher is running and the route countries still match. Cancel if you changed networks, VPN sessions or DNS yourself.
- If the action is unavailable and you’ve confirmed the addresses are leftovers, open **System Settings → Network**, choose the affected service, then **Details → DNS**. Remove `10.2.0.1` and `2a07:b944::2:1` if present, and restore any DNS servers you had added.

**Restore Automatic DNS** can’t recover a manual DNS list that the CLI cleared.

### A change was interrupted

Wait for the CLI to finish, then press **⌘R** in Connection Status. If the warning stays, choose **Review Interrupted Change**. This clears the marker after checking that no VPN command is running. It never repeats the command.

### The status is Unknown

The CLI may have changed in a way this version doesn’t support. Check for an extension update, then check the CLI in **Set up Proton VPN**.

For problems with the CLI itself, see its [issue tracker](https://github.com/stevelacey/proton-vpn-cli-macos/issues). Leave IP addresses and credentials out of reports.

## Uninstall

Removing the extension from Raycast leaves the CLI, its background agent, helper and sudo rule installed. If you still use the CLI, keep those components.

To remove the CLI too, disconnect and verify that DNS works first. These steps match CLI 1.2.9. Check the [formula](https://github.com/stevelacey/homebrew-tap/blob/main/Formula/proton-vpn-cli.rb) and installed paths before removing anything. Stop if sign-out fails or a path belongs to another installation.

1. Run `brew info stevelacey/tap/proton-vpn-cli` to confirm the installation. Sign out in Terminal with `"$(brew --prefix stevelacey/tap/proton-vpn-cli)/bin/protonvpn" signout`.
2. Unload the watcher if it’s registered and remove its LaunchAgent file if present.

   ```sh
   launchctl bootout "gui/$(id -u)/com.steve.protonvpn.watch"
   rm "$HOME/Library/LaunchAgents/com.steve.protonvpn.watch.plist"
   ```

3. Review each path below. The first command revokes passwordless access to the helper. The others delete the helper and its private copies of the tools. Run each applicable line separately. The last line removes the entire directory and its contents.

   ```sh
   sudo rm /etc/sudoers.d/proton-vpn-cli-macos
   sudo rm /usr/local/libexec/proton-vpn-cli-macos-helper
   sudo rm -r /usr/local/libexec/proton-vpn-cli-macos
   ```

4. Run `HOMEBREW_NO_AUTOREMOVE=1 brew uninstall stevelacey/tap/proton-vpn-cli` to remove the CLI and keep its dependencies. Without this option, Homebrew may also remove tools it considers unused.

CLI settings and cached files may remain under `~/.config/Proton/VPN` and `~/.cache/Proton/VPN`. Check whether another client uses them before deleting anything.
