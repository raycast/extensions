# Team Time

A Raycast extension that allows you to see what time it is in different cities and countries around the world. Easily track multiple time zones for your distributed team.

## Features

- Add cities from around the world to track their current time
- Time updates every minute automatically
- Customize how time zones are displayed in the menu bar
- Choose between 12-hour or 24-hour time format
- Group cities that share the same current time
- Give cities a nickname, such as NYC for New York City
- Show saved city times in a Root Search widget

## Usage Tips

### Time Synchronization

When you install the extension, the interval timer starts at the exact time of installation. For example, if you install at 1:30:30 PM, the next update will happen at 1:31:30 PM (not at 1:31:00 PM).

**To synchronize with exact minutes:**

- Run the "Team Time" command manually at the beginning of a minute (e.g., exactly at 1:31:00)
- This will reset the timing interval to align with the clock

### Managing Time Zones

1. Use the "Manage Time Zones" command to add or remove cities
2. Use the "Edit Label" command to set city nicknames and customize how time zones appear in the menu bar

### Team Time Widget

1. Run **Manage Widgets** and add **Team Time**
2. The card shows up to 12 saved cities, in the same order as Manage Time Zones
3. Times refresh every minute while the card is visible, and in the background while Raycast is hidden

## Preferences

- **Time Format**: Choose between 12-hour (e.g., 3:45 PM) or 24-hour format (e.g., 15:45)
