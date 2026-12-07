# Tunnelblick

## About

This extension interacts with [Tunnelblick](https://tunnelblick.net) to interact
with configurations.

## Commands

### `Tunnelblick`

Uses Apple Script to fetch configurations (opens Tunnelblick in the background).  
Available actions:

- Connect / Disconnect / Cancel Connecting (`↩`)
- Refresh (`⌘ + R`)
- Disconnect All (`⌃ + ⇧ + X`)

While a configuration is connecting or disconnecting, the list shows Raycast's loading indicator and the
row shows the current Tunnelblick stage until the connection is up or down. Connected configurations show the
traffic received and sent since Tunnelblick was launched (can be turned off with the "Show traffic of
connected configurations" preference). When Tunnelblick is running, the configurations appear right away and their states follow as soon as
they are loaded. If Tunnelblick isn't running, the command launches it in the background.
If you quit Tunnelblick while the command is open, refreshing doesn't launch it again; the command offers to
launch it instead.
Configurations you connect to most often and most recently are listed first (can be turned off with the
"Show frequently used configurations first" preference). When connecting fails, the error
toast can open Tunnelblick's "VPN Details" window with the connection log.
