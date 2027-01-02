# System Monitor

Shows CPU load, memory usage and temperature sensors in a widget at the top of Raycast's Root Search.

## Widget

Run **Manage Widgets** in Raycast and add **System Monitor**. Press `⌘ +` / `⌘ -` on the selected widget to resize it.

Settings (Manage Widgets, or the extension's settings page):

| Setting | Description |
| --- | --- |
| Layout | Compact List (everything on one card), Dials or Rings |
| Show CPU / Show Memory | Turn each metric on or off |
| Temperature Unit | Celsius or Fahrenheit |

Colors turn orange from 70% load or 70°C and red from 90% load or 85°C. In the Compact List layout, hover a value for details such as memory in GB or the temperature in both units. A card shows up to 12 items, so with CPU and Memory on you can pick up to 10 sensors. Page through the items with `⇧ ⌘ ↓` / `⇧ ⌘ ↑`. If temperature readings fail, the card explains the error and retries automatically.

## Choosing temperature sensors

Run **Select Temperature Sensors** (or press Enter on the widget). Sensors are grouped as CPU, GPU, Battery, Airflow, Memory, Trackpad, Power & Charging and Storage, with live values.

- `Enter`: show or hide the sensor in the widget
- `⇧ ⌘ R`: reset to the default sensors
- `⇧ ⌘ ⌫`: clear the selection

Sensors without a known name are listed as raw keys under *Other* and *Other (SMC)*.

## Requirements and limits

- macOS on Apple Silicon. Sensor names follow M1-generation key tables; other chips may show more raw keys.
- Xcode (with the Swift toolchain) is needed to build the extension from source.
- Temperatures are read with the AppleSMC and IOHID interfaces through a small Swift package in `swift/`. It is read-only, needs no administrator rights and sends nothing over the network.
- Some sensor names (Battery Management Unit, Airflow, Power Supply and Wireless Proximity) are best-effort and may not match every Mac model.
