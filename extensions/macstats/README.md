# MacStats

See how your Mac is doing at a glance: CPU, memory, disk, GPU and network usage, and battery level.

## Commands

- **System Stats** lists every reading with live updates. Its actions open Activity Monitor or copy a summary of the current stats.
- **System Stats in Menu Bar** shows CPU usage in the menu bar, with memory, disk, GPU, network and battery in its menu.

## Widgets

- **System Stats** shows each reading as a number with concentric rings.
- **System History** draws line charts of CPU, memory, GPU and network over the last ten minutes.

## Setup

None. MacStats reads everything with tools built into macOS (`vm_stat`, `ioreg`, `netstat` and `pmset`), so there's no companion app to install and nothing to configure. GPU appears when your Mac reports GPU utilization, and battery appears on Macs with a built-in battery.
