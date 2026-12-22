# Hue

Quickly and easily control Philips Hue lights

## Setup

Before using the extension, you need to link with your Philips Hue bridge.

### Automatic setup

Use any of the commands except the "Toggle All Lights" command and follow the instructions.

### Manual setup

1. Find the IP address of your Hue Bridge
2. Go to the extension’s settings and enter the IP address, and a username if you already have one
3. Use any of the commands except "Toggle All Lights". Without a username, it asks you to press the bridge’s link button

## Widgets

**Hue Rooms and Zones** shows up to 12 rooms, then zones, each sorted by name, as Control Groups lists them. Each row
shows whether the group's lights are on and their brightness, and how many are on when only some are. The card
connects to the bridge the extension already linked with. It never links or looks for the bridge again. If the
bridge isn't set up or doesn't answer, the card says so, and Open Control Groups links or reconnects it.

To switch single lights with one click, name them in the widget's **Lights** preference, separated by commas, as in
the Hue app. They come first on the card. Clicking one turns it on or off; its other action opens Control Lights.

- **Open Control Groups**: the card's and each room's and zone's first action
- **Turn [Room] On** and **Turn [Room] Off**: switch that room or zone on or off, whatever the card showed
- **Turn All Lights off**: switches every light off
- **Refresh**: reads the bridge again. The card also refreshes every 30 seconds while it's on screen, and every 15
  minutes while Raycast is hidden

## AI

With Raycast Pro, mention `@hue` in Raycast AI to control lights, rooms, zones and scenes by name, like "@hue dim
the office to 30%".

## Icons

The light, room and zone icons are from the Philips Hue app's icon font.
