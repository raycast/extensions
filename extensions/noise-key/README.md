# Noise Key

Toggle noise cancellation on the AirPods or Bose headphones you're listening with, from one Raycast command. Assign a hotkey to **Toggle Noise Cancellation** and press it to switch.

## Supported headphones

| Headphones | Toggle | Status |
| --- | --- | --- |
| AirPods with ANC | Noise Cancellation ↔ Off | Tested (AirPods 4) |
| Bose QC Ultra Headphones (2nd Gen) | ANC on ↔ off | Tested |
| Bose QC45, QuietComfort Headphones, QC Earbuds | Quiet ↔ Aware | Untested |
| Bose QC35 | ANC high ↔ off | Untested |
| Bose Noise Cancelling 700 | Most ↔ least cancelling | Untested |

The headphones must be the current sound output, and their name must include "AirPods" or "Bose".

## Setup

- **AirPods**: allow Raycast in System Settings → Privacy & Security → Accessibility. Turn on the Off listening mode for your AirPods and show Sound in the menu bar; the command switches modes through that menu.
- **Bose**: allow Raycast in System Settings → Privacy & Security → Bluetooth.

## Credits

Bose protocol details come from [bosectl](https://github.com/aaronsb/bosectl) (MIT). Source and standalone app: [Nunuscloud/noise-key](https://github.com/Nunuscloud/noise-key).
