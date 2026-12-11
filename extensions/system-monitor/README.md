<p align="center">
    <img src="./assets/command-icon.png" width="150" height="150" />
</p>

# System Monitor

This is a [Raycast](https://raycast.com/) extension that allows you to monitor your system's CPU, Memory, Disk and Battery usage.

❕ You can toggle between free and used display modes for CPU, Memory and more in `Preferences`.

## Custom Menubar Text

❕ You can customise the menubar dropdown text in `Preferences`. Hover over the textbox to see what tags are available for each module. There are two tags that are always available: `<BR>` adds a linebreak, and `<MODE>` shows "Free" and "Used" depending on display mode.

The 10-second background refresh updates CPU and storage without starting external programs. Memory uses the same macOS accounting as the Memory tab and updates when you open the menu. Between openings, the menu-bar title keeps the last Memory value. Network, temperature, and battery work the same way. These values remain unavailable until the first user-opened collection.

## Widget

Add **System Monitor** from Manage Widgets in Raycast to see CPU, memory, disk and battery gauges in Root Search.

- **CPU** shows the busy share of all cores. Hover for the user and system split and the 1-minute load average.
- **Memory** uses the same accounting as the Memory tab, and its colour follows macOS memory pressure. Hover for compressed memory and swap.
- **Disk** shows how full the startup disk is and how much space is free. macOS can reclaim purgeable space on top of that figure.
- **Battery** shows the charge and the time left. Macs without a battery don't get this gauge.

Click a gauge to open the matching Activity Monitor tab. The widget settings turn each gauge on or off, switch between rings and dials, and set the refresh interval. The widget samples only while Raycast shows it, and it doesn't sample a hidden gauge. If a reading fails, its gauge dims and keeps the last value until the next successful read.

## Disk I/O

❕ The I/O rate on the boot volume's pane comes from `iostat`, which reports **combined** read and write throughput — macOS does not split the two.

## Data and Privacy

- The monitoring commands read system data locally via macOS tools (`system_profiler`, `sysctl`, `ps`, `pmset`, `iostat`, `diskutil`). When you use Ask System Monitor, Raycast AI receives the current CPU, memory, disk, and battery readings. The AI tool does not include your serial number, hostname, or process list.
- **System Info** and the **Copy System Report** action include your Mac's serial number and hostname. Review the report before sharing it.
