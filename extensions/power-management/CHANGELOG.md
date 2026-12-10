# Power Management Changelog

## [Power Status Widget] - {PR_MERGE_DATE}

- The **Power Status** widget shows the battery gauge, the power source, and the active power mode in Raycast Root Search.
- The ring is green above 30% charge. It is yellow from 11% to 30% and red at 10% or below.
- The widget shows the adapter wattage when macOS supplies this value.
- In **Configure Widget**, you can show or hide the power source icon, the active power mode, and the adapter wattage.
- Set the **Refresh Interval** for the widget while it is visible.
- On supported Macs, **Toggle High Power Mode** changes the mode for the current power source between **High Power** and **Automatic**.
- When you disable Low Power Mode, profiles that use High Power keep their settings.
- Use **Click Action** to set what the widget does when you click it or press **Enter**. You can toggle Low Power Mode, open Low Power Mode Settings, or open macOS Battery Settings.

## [More Commands] - 2024-04-20

- Added commands to directly enable & disable low power mode
- Added a low power detail command to see the status of low power mode on AC and battery power and toggle them individually
- Cleaned up & improved UI response of menubar command

## [Improvements] - 2024-04-07

- Added menubar command to see the state on the icon and also a toggle button to operate alternatively

## [Fixes & Improvements] - 2024-02-27

- Check if `sudo` appears to support touch ID and use it instead of AppleScript
- Increase timeout for AppleScript in case user makes typos

## [Fixes] - 2024-02-15

- Fixed command not working when there is an option for "high power mode"

## [Initial Version] - 2023-12-26

- Added `Toggle Low Power Mode` command
