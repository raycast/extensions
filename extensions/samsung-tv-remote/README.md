# Samsung TV Remote

Control a Samsung TV from Raycast on macOS over your home network. Use the directional pad, adjust volume, change sources or control playback without a separate server.

![Remote layout preview with volume, navigation, channels and playback](docs/remote.png)

## Pair a TV

1. Turn on the TV and connect it and your Mac to the same trusted network. Enable IP Remote on the TV if available. Allow Raycast local network access if macOS asks.
2. Run **Manage Samsung TVs**. Look for the advertised TV name and verify its IP address. Choose a discovered address or **Enter IP Address**. You can also set **Manual TV Address** in extension preferences.
3. Verify the address in the TV's network settings, optionally give it a nickname, and choose **Pair TV**. Approve **Raycast TV Remote** on the TV within one minute. A USB keyboard may help if the remote is missing.
4. Open **Samsung TV Remote**. Select a button and press Return. Use **Manage Samsung TVs** to change the active TV, pair again or forget a device. Use **Rename TV** in the actions menu to assign room names without pairing again. Clearing a nickname restores the network name. Identical active names include an IP address.

## Shortcuts

| Keys | TV action |
| --- | --- |
| Command + arrow | Navigate |
| Command + Return | Select |
| Command + H / B | Home / Back |
| Command + S | Source |
| Command + = / − | Volume up / down |
| Command + M | Mute |

Assign global hotkeys in Raycast to **Increase TV Volume**, **Decrease TV Volume**, **TV Mute** and **TV Home**. They use the active TV.

## Compatibility and privacy

Designed for Samsung TVs supporting token-based remote control over secure WebSockets on port 8002. Discovery and authenticated connection tested on a Q60B. Button support varies by model and app. The TV must already be on. This independent extension is unaffiliated with Samsung.

Opening device management sends a local SSDP discovery request. If multicast is blocked, enter a private IPv4 address manually. If pairing was denied, check the TV's Device Connect Manager. If the address changes, forget the old entry and pair again.

The first pairing trusts the TV certificate at the address you verify. Raycast stores its fingerprint, token, nickname and IP in encrypted local storage. A certificate change requires fresh pairing. Forgetting a TV removes the local entry. To revoke access, also remove the remote on the TV. No analytics or cloud service is used.

## Development

With Raycast and Node.js 22 or later installed, run `npm ci`, then `npm run dev`. Run `npm run lint` and `npm run build` before submitting changes.

MIT license. Button glyphs from Lucide. See [third-party notices](THIRD-PARTY-NOTICES.txt).
