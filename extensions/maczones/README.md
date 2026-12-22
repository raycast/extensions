# MacZones

Control [MacZones](https://maczones.app), a window manager for macOS, from Raycast.

## Setup

1. Install MacZones 1.7.0 or later from [maczones.app](https://maczones.app). It's a paid app with a 14-day free trial.
2. Open MacZones and allow Accessibility access when it asks. MacZones needs it to move windows.
3. In MacZones, go to **Settings → General** and turn on **Let links run MacZones actions**. It's off by default, and this extension can't do anything without it.

## Commands

- **Move Window to Zone**: type a zone number, such as `2`. Add a display number to use another display.
- **Window Actions**: halves, thirds, fill display, center, and other MacZones shortcuts.
- **Switch Layout**: pick another layout for the front window's display.
- **Run Scene**: put a saved set of windows back in place. Save scenes in MacZones under **Settings → Scenes**.

The extension reads your layout and scene names from MacZones' files on your Mac. It doesn't send anything over the network.
