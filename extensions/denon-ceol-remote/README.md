# Denon CEOL Remote

Control power, volume, mute, inputs and the sleep timer on a Denon CEOL receiver over your local network.

## Supported Models

| Receiver | Compatibility |
| --- | --- |
| Denon CEOL piccolo DRA-N5 | Verified discovery, live status and input display on a physical receiver. |
| Denon CEOL RCD-N8 | Targets the same [Denon Ethernet control protocol](https://community.symcon.de/uploads/short-url/p4hVmhswD4onoJ6gPrSdZOSeRFH.pdf). Hardware testing is still needed. |

This independent extension targets these two models. Discover may also list other Denon or Marantz devices. A discovery result alone does not establish compatibility.

## Requirements

- Raycast installed on macOS.
- A supported Denon CEOL receiver on the same LAN.
- Network Standby enabled on the receiver if you want Power On to work while the unit is in standby.
- A stable receiver IP address. A DHCP reservation in your router is recommended.

## First-Time Setup

Raycast blocks the control, status, and menu bar commands until the Host preference is set. This is intentional: those commands need the receiver IP address or hostname before they can talk to your Denon CEOL.

If you do not know the receiver IP address, run the Discover command first. It can run before Host is set, and it helps find Denon-like devices on your local network. Copy the host from the matching receiver, then paste it into the Host field in Raycast preferences.

## Preferences

- Host: required IP address or hostname of the Denon CEOL receiver. Commands are blocked until this is set; use Discover first if you do not know it.
- Port: defaults to `23`, the Denon TCP control port.
- Timeout: defaults to `1500` ms.
- Maximum Volume: defaults to `25` as a safety cap for Set Volume and Volume Up. Volume Down works even above the limit.

## Commands

- Power On
- Standby
- Volume Up
- Volume down
- Set Volume
- Mute On
- Mute Off
- Set Input
- Set Sleep Timer
- Remote (search for Status)
- Discover
- Menu Bar

## Remote

Open Remote to see the current input, volume, mute and power. Press Return on a row to use it. Use ⌘= and ⌘− for volume steps, ⌘R to refresh and ⌘K for actions. Favorite inputs appear below the controls. Sleep Timer offers presets and custom durations. The timer pill estimates minutes left from the last timer sent by this extension. It survives reopening Remote. Changes made on other remotes can make the estimate inaccurate.

### Volume shortcuts

Assign hotkeys to **Volume Up** and **Volume Down** in Raycast settings to adjust the receiver from other apps. Rapid presses for the same receiver are combined after a 180 ms pause. For example, three increases and one decrease request a two-step increase. Remote groups its own shortcuts separately and queues presses received while a request is in progress.

The extension reads the current volume before applying the change and caps increases at Maximum Volume. The extension retries a refused connection once before sending an action. If a command times out after sending, refresh before trying again.

## Input Switching

Set Input shows a shared list for both models. Choose a source available on your receiver.

- **Both models** — Internet Radio, Music Server, Spotify, iPod, USB, Analog In, Digital In and Portable In. Analog In selects Analog In 1 on the RCD-N8.
- **RCD-N8 only** — CD, FM, DAB and AM. AM is limited to the Japanese model. Tuner options vary by region.

Streaming services depend on the receiver’s firmware and the service provider. Selecting a source does not sign you in or start playback.

Press ⌘F in Set Input to add or remove a favorite. A star marks favorites and a Current label identifies the active input. Favorites appear in Remote and the menu bar. The menu bar hides the section until you add a favorite.

## Sleep Timer

Leave the argument empty to see the estimated time left and presets for 15, 30, 45, 60, 90 or 120 minutes. Remote and Set Sleep Timer share the same estimate for each receiver. Set Sleep Timer accepts `off` or any whole-minute duration from `1` to `120`. The menu bar has one Sleep Timer item in the Controls section; selecting it opens Set Sleep Timer so you can enter the duration there.

## Discovery

The Discover command tries SSDP/UPnP and Bonjour/mDNS, then shows Denon-like devices. Select a device to copy its host and open extension preferences so you can paste it into the Host field. You can still copy the host manually from the secondary action.

One receiver may appear twice under different names. If both entries show the same IP address, either works. If discovery does not find your receiver, enter the IP address manually in Raycast preferences and use the regular control commands.

## Menu Bar

Run **Menu Bar** once to show the speaker icon. The number beside it shows the volume when the receiver is on. The icon changes when muted. Open the menu for status, power, volume, mute, favorite inputs, the sleep timer and Refresh.

The extension updates the indicator after controls run. Enable Background Refresh for Menu Bar in Raycast to check for changes from other remotes every minute. Use Refresh for an immediate reading.

## Privacy

Control commands connect to the configured host over TCP. Discover listens for local network announcements and retrieves device descriptions from addresses advertised by devices. Use discovery on a trusted network. Raycast stores favorites, the last menu status and timer estimates locally. It does not use cloud services, analytics, account credentials, or external APIs.

## Troubleshooting

- If commands fail, confirm the receiver and Mac are on the same LAN.
- If Power On fails from standby, enable Network Standby on the receiver.
- If the receiver IP changes, set a DHCP reservation in your router and update the Host preference.
- If direct Set Volume is blocked, raise the Maximum Volume preference intentionally. The protocol supports `0` to `60`, but the extension defaults to a safer maximum of `25`.
