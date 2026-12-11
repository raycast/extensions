# Stats Widgets

A Raycast widget that shows CPU, memory, disk and battery usage as gauges.

## Widget

Add **System Stats** from Manage Widgets in Raycast.

- **CPU** shows the busy share of all cores. Hover for the user and system split and the 1-minute load average.
- **Memory** shows used memory the way Activity Monitor counts it. The colour follows macOS memory pressure, so a Mac at 80% used stays green until the system is short of memory. Hover for compressed memory and swap.
- **Disk** shows how full the startup disk is and how much space is free. macOS can reclaim purgeable space on top of that figure.
- **Battery** shows the charge and the time left. It turns yellow at 20% and red at 10%. Macs without a battery don't get this gauge.

CPU and disk turn yellow at 60% and red at 85%.

Click a gauge to open Activity Monitor. If Activity Monitor isn't running yet, it opens on the matching tab. The card's action menu has the same four actions.

If a reading fails, its gauge dims and keeps the last value until the next successful read. Choose Refresh from the card menu to read everything again straight away.

## Settings

- **CPU**, **Memory**, **Disk**, **Battery** turn each gauge on or off. The widget doesn't sample a hidden gauge.
- **Click** makes each gauge clickable. Turn it off if you don't want Raycast's hover effect on the gauges.
- **Gauge Style** switches between rings and dials.
- **Refresh Every** sets how often the gauges update while the widget is visible. The default is 5 seconds.

## Performance

The widget samples only while Raycast shows it. A sample takes a few milliseconds, and the card redraws only when a displayed number changes. The battery reading refreshes at most every 30 seconds.
