# Dexcom Reader

A Raycast extension that allows you to view your Dexcom glucose readings directly from Raycast. This extension provides a convenient way to monitor your blood glucose levels without having to open the Dexcom app on your phone.

## Features

- View glucose readings of any patient using Dexcom CGM
- Widgets for the latest reading and a chart of recent history

## Installation

1. Install the extension from the Raycast Store
2. Start using the "Glucose Readings" command.
3. The first time you will be prompted to add your credentials from dexcom and region of account.(This credentials stay on your device).
4. Continue and you will see the latest glucose readings

## Commands

- `Glucose Readings`: View last 24h of glucose readings from Dexcom

## Widgets

- `Glucose History`: The latest reading and trend over a chart of the last 1, 3, 6, 12 or 24 hours. The chart's line is green while the latest reading is in range, red while it's below your low threshold and yellow while it's above your high one, with a dashed line at your low threshold, or at your high one if the latest reading reaches it. It can draw a line or, for shorter ranges, a dot per reading.
- `Current Glucose`: The latest reading and trend in large type.

## Known Issues

- I haven't properly tested the links to get the info if your account was created outside of North America, so feel free to open an issue or a PR if you encounter any problems.

## Author

- Pablo Medina
