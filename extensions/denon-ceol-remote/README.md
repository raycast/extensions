# Denon CEOL Remote

Control power, volume, mute, inputs and the sleep timer on a Denon CEOL receiver over your local network.

## Supported Models

| Receiver | Compatibility |
| --- | --- |
| Denon CEOL piccolo DRA-N5 | Verified discovery, live status and input display on a physical receiver. |
| Denon CEOL RCD-N8 | Targets the same [Denon Ethernet control protocol](https://community.symcon.de/uploads/short-url/p4hVmhswD4onoJ6gPrSdZOSeRFH.pdf). Hardware testing is still needed. |

This independent extension is designed for the two models above. Discover may find other Denon or Marantz devices, but they may not work with the extension.

## Requirements

- Raycast installed on macOS.
- A supported Denon CEOL receiver on the same LAN.
- To wake the receiver from standby, enable Network Standby on the receiver.
- A stable receiver IP address. A DHCP reservation in your router is recommended.

## First-Time Setup

1. Run **Discover**, or open **Remote** and press Return to find receivers.
2. Select your receiver and press Return to copy its address and open preferences.
3. Paste the address into **Host**.

Already know the address? Press ⌘K during setup and choose **Enter Host Manually**. From the menu bar, choose **Set Receiver Host**.

## Preferences

- Host: receiver IP address or hostname. Required for control, optional for discovery.
- Port: defaults to `23`, the Denon TCP control port.
- Timeout: defaults to `1500` ms.
- Maximum Volume: defaults to `25` as a safety cap for Set Volume and Volume Up. Volume Down works even above the limit.

## Commands

- Power On
- Standby
- Volume Up
- Volume Down
- Set Volume
- Mute On
- Mute Off
- Set Input
- Set Sleep Timer
- Remote (search for Status)
- Discover
- Menu Bar

## Remote

Standalone commands close Raycast on success. Remote stays open. If Raycast can’t confirm the new volume, check the receiver before trying again.

Select a control and press Return. Use ⌘= and ⌘− to adjust the volume, ⌘R to refresh and ⌘K for actions. Favorite inputs appear below the controls.

### Volume shortcuts

In **Set Volume**, enter `15` for an exact level or `+4` or `-4` to adjust by four steps. To preview first, press Return with the field empty or select **Volume** in Remote. Type your change, then press Return to apply it or Escape to go back.

**Volume Up** and **Volume Down** move one step by default. For four steps, enter `4`. Enter a number from 1 to 60 without a sign. The command sets the direction.

Assign hotkeys to **Volume Up** and **Volume Down** in Raycast settings. Rapid presses combine into one change. Three presses up and one down raise the volume by two steps.

Volume adjustments stop at zero or **Maximum Volume**. If a command times out, refresh before trying again.

## Input Switching

Set Input shows a shared list for both models. Choose a source available on your receiver.

- **Both models** — Internet Radio, Music Server, Spotify, iPod, USB, Analog In, Digital In and Portable In. Analog In selects Analog In 1 on the RCD-N8.
- **RCD-N8 only** — CD, FM, DAB and AM. AM is limited to the Japanese model. Tuner options vary by region.

Streaming services depend on the receiver’s firmware and the service provider. Selecting a source does not sign you in or start playback.

In **Set Input**, press ⌘F to add or remove a favorite. Starred inputs appear in Remote and the menu bar. **Current** marks the active input.

## Sleep Timer

Enter 1–120 minutes, or enter `off` or `0` to cancel. Leave the field blank for presets and the estimated time left. Remote and Set Sleep Timer share the estimate for each receiver. Changes made with another remote can make it inaccurate.

## Discovery

**Discover** searches your network using SSDP and Bonjour. Press Return to copy the address and open preferences, or use ⌘K to copy the address without opening preferences.

If two results share an IP address, either works. If your receiver is missing, enter its IP address in **Host**.

## Menu Bar

Run **Menu Bar** to show the speaker icon. It shows the volume when the receiver is on and changes when muted. Open the menu for controls, favorites and the sleep timer.

The menu bar updates after each command. Enable **Background Refresh** to check for other changes every minute, or choose **Refresh** to check now.

## Privacy

The extension connects directly to your receiver over TCP. Discover reads device announcements and descriptions on your local network. Use it only on trusted networks. Favorites, status and timer estimates stay on your Mac. The extension uses no cloud services, analytics, account credentials or external APIs.

## Troubleshooting

- If commands fail, confirm the receiver and Mac are on the same LAN.
- If Power On fails from standby, enable Network Standby on the receiver.
- If the receiver IP changes, set a DHCP reservation in your router and update the Host preference.
- If a level exceeds **Maximum Volume**, try a lower level. The default limit is `25` on a scale of `0–60`.
