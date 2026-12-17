# Dygma Layer Lens

Find a key on your current Dygma keyboard layer without dedicating a physical key to the overlay. Open Raycast and run **Show Layer Lens Temporarily**. Press Return for a 10-second preview, or press Tab and enter a duration in seconds. You can switch layers while the overlay is open.

## Setup

1. Install [Bazecor 1.14.0 or later](https://github.com/Dygmalab/Bazecor/releases) in Applications on your Mac. Connect a Dygma keyboard with firmware that supports Layer Lens.
2. Open **Settings → Layer Lens** in Bazecor. Enable Layer Lens and follow the setup instructions for your keyboard. Confirm you can toggle the overlay from Bazecor’s menu bar.
3. Keep Bazecor running. Background mode works. Search for **Layer Lens** in Raycast.

If you use a layer without letter keys, start the preview before switching to it. When learning a new layout, try **Enable Layer Lens Auto-Show** so you can keep both hands on the keyboard.

## Commands

| Command | What it does |
| --- | --- |
| **Check Layer Lens Status** | See the current pin state, preview countdown, and auto-show settings. Choose a preview preset or adjust the duration for layer changes. |
| **Toggle Layer Lens** | Show or hide the overlay. Toggling during an automatic layer preview keeps it visible. |
| **Show Layer Lens** | Keep the overlay visible, even after a timed preview would have ended. |
| **Hide Layer Lens** | Remove the pin and cancel a timed preview. Automatic previews can still appear. |
| **Show Layer Lens Temporarily** | Show the overlay once for 1–3600 seconds. The default is 10 seconds. Repeat to reset the timer. A manually pinned overlay stays open. |
| **Enable Layer Lens Auto-Show** | Choose a preview duration of 1–10 seconds for layer changes. Leave the field empty to keep the saved duration. Returning to the base layer can end the preview early. |
| **Disable Layer Lens Auto-Show** | Stop automatic previews. Bazecor remembers the saved duration. |

All commands work without arguments. Assign [aliases or hotkeys](https://manual.raycast.com/command-aliases-and-hotkeys) individually if you like.

## Troubleshooting

- **No overlay** — Check that Bazecor is running and Layer Lens works from its menu bar. If you have just enabled it, toggle the overlay once in Bazecor.
- **The overlay stays open** — Run **Hide Layer Lens**. If Bazecor restarts or another process rewrites its settings during a timed preview, the timer skips dismissal to avoid reversing your changes.
- **Status looks out of date** — Press ⌘R in **Check Layer Lens Status**. The saved pin state excludes short automatic previews and key holds.

## How it works

The extension calls [Bazecor’s command-line interface](https://github.com/Dygmalab/Bazecor/blob/v1.14.0/src/lens/main/lens-cli.ts). Bazecor exposes a toggle and a timer for layer changes. The extension reads the [saved Layer Lens settings](https://github.com/Dygmalab/Bazecor/blob/v1.14.0/src/lens/main/lens-settings.ts#L142-L153) to handle explicit show and hide commands. A separate local timer handles one-time previews after Raycast closes.

All processing stays on your Mac. The extension reads Bazecor’s local settings, stores temporary preview information in Raycast’s support directory, and sends changes through Bazecor. It never writes to the keyboard map or directly edits Bazecor’s configuration.

## Development

Use Node.js 26 and npm. Run `npm ci`, then `npm run dev` to import the development extension into Raycast. Run `npm test` for the controller tests, which use simulated state. Run `npm run build` to generate the Raycast types and test the distribution build, then `npm run check` and `npm run lint`.

This is an independent community extension.
