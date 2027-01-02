# AirTouch

Control Polyaire AirTouch ducted air conditioning from Raycast.

This extension uses the shared JavaScript SDK and protocol implementation from [oscartbeaumont/airtouch](https://github.com/oscartbeaumont/airtouch), published as [@oscartbeaumont/airtouch](https://www.npmjs.com/package/@oscartbeaumont/airtouch).

## Setup

- Make sure your computer is on the same network as the AirTouch console.
- Open **Raycast → Extensions → AirTouch**.
- Enter the console's LAN IP address, or leave **Console IP Address** blank to discover it automatically.
- Leave **Console Driver** on **Auto Detect**, or choose AirTouch 2/2+, AirTouch 4 or AirTouch 5 explicitly.
- Enter the console port only if it uses a non-standard port.

## Commands

- **View Status** — AC and zone overview with power, temperature, mode, fan speed, zone and damper controls.
- **Set Temperature** — set the AC target temperature.
- **Set Mode** — choose auto, heat, dry, fan or cool.
- **Set Fan Speed** — choose a supported fan speed.
- **Control Zones** — open or close zones and adjust dampers.
- **Customize Room Icons** — choose custom emojis for each room shown on the AirTouch Rooms widget.
- **Discover Consoles** — find AirTouch consoles on the local network.
- **Toggle Power** — quickly turn the configured AC unit on or off.
- **Menu Bar Status** — optional macOS menu bar item with live status and quick controls.

## Widgets

- **AirTouch Status** — compact AC target/room temperature, mode and fan summary with quick controls.
- **AirTouch Rooms** — every room plus the thermostat in a compact grid with hover details and quick zone controls. Room icons are customizable and default to stable random icons.

## Notes

The AirTouch 2/2+ driver is hardware-tested. AirTouch 4 and AirTouch 5 support is based on their community-documented local protocols and is marked experimental. The console API is unauthenticated, so use this extension only on a trusted local network.
