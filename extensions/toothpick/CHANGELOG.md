# Toothpick Changelog

## [Bluetooth Devices Widget] - {PR_MERGE_DATE}

- Added a **Bluetooth Devices** widget that lists connected devices with the battery levels they report (main, case, left and right), followed by favorite devices that are not connected.
- Clicking a device opens **Manage Bluetooth Connections**. On macOS, each device also has a **Connect** or **Disconnect** action that uses the selected Bluetooth backend.
- Updated `@raycast/api` to 2.16.

## [Windows Support] - 2026-09-11

- Added Windows support for connecting, disconnecting, toggling, and refreshing Bluetooth headphones and speakers.
- Windows connections turn Bluetooth on when needed and give the device you chose priority over automatic reconnections.
- blueutil on macOS now turns Bluetooth on before connecting.

## [Add Keyboard Shortcuts] - 2026-05-16

- Added the standard Refresh keyboard shortcut to the **Refresh** action in Manage Bluetooth Connections.

## [Refresh Device and Refresh All Commands] - 2026-05-05

- Added a **Refresh** action in Manage Bluetooth Connections which disconnects and reconnects a device.
- Added commands: **Refresh Device**, **Refresh Favorite Device #1/#2/#3**.
- Added command **Refresh All** (`blueutil` only).

## [Keyboard Shortcuts to Copy] - 2026-01-08

- Added `Keyboard` `Shortcut`s to copy `Action`s
- Added error handling in manage command to account for missing `blueutil`
- Modernized extension to use latest Raycast config

## [AI Tools] - 2025-02-21

- Added AI tools for viewing, connecting and disconnecting Bluetooth devices.

## [Hotfix] - 2025-01-21

- Add an action for copying the device name

## [Hotfix] - 2024-05-15

- Fixed device not disconnecting sometimes on AppleScript backend.

## [QoL Improvements] - 2024-05-06

- Extended favorite devices functionality to toggle specific devices

## [Update] - 2024-05-02

- Fixed an error when using deeplink in background

## [Update] - 2024-04-22

- Updated dependencies
- Fixed an error when using deeplink in background

## [QoL Improvements] - 2023-11-30

- Extended favorite devices functionality to disconnecting from specific devices

## [QoL Improvements and Device Additions] - 2023-10-13

- Added rudimentary mappings for the following devices:
  - Samsung Galaxy Buds+ (custom icon)
- Added the option to provide a custom 'blueutil' directory

## [QoL Improvement] - 2023-10-05

- Made bluetooth backend preference an optional preference.

## [QoL Improvements and Device Additions] - 2023-09-28

- Added rudimentary mappings for the following devices:
  - Bose Noise Cancelling Headphones 700 (custom icon)
- Made 'Mapped devices' dev menu toggle state via any item.

## [Blueutil Bluetooth Backend] - 2023-09-01

- Added 'blueutil' as experimental Bluetooth backend
- Fixed 'Connect device' & 'Disconnect device' toast notifications
- Updated dependencies

## [QoL Improvements and Device Additions] - 2023-06-14

- Added rudimentary mappings for the following devices:
  - Logitech MX Master 3 (custom icon)
  - Logitech MX Master 3S (custom icon)
  - Sony WH-1000XM5 (custom icon)
  - Sony WH-1000XM4 (custom icon)
  - Sony WH-1000XM3 (custom icon)
  - Bose QC 35 (custom icon)
  - Bose QC 35 II (custom icon)
- Hooked favorite device commands' subtitles to corresponding device's name
- Configured SVG optimization
- Cleaned up codebase a little bit
- Added a guide for setting up favorite devices in README.md

## [Partial Device Support Addition] - 2023-02-17

- Added rudimentary mappings for the following devices:
  - Jabra Elite 85t (custom icon)
- Cleaned up codebase a little bit

## [Partial Device Support Addition] - 2023-02-10

- Added rudimentary mappings for the following devices:
  - Google Pixel Buds Pro (custom icon)

## [Partial Device Support Addition] - 2023-01-25

- Added rudimentary mappings for the following devices:
  - Sony WF-1000XM3 (battery level and custom icon)

## [Partial Device Support Addition] - 2023-01-18

- Added rudimentary mappings for the following devices:
  - Sony WF-1000XM4 (battery level and custom icon)

## [Partial Device Support Additions] - 2022-12-13

- Added rudimentary mappings for the following devices:
  - Sony WH-1000XM3 (battery level)
  - Older Apple Magic Keyboards

## [Toast Status Fix] - 2022-12-12

- Fixed an issue where the 'Connecting...' toast status would not show up

## [Partial Device Support Additions] - 2022-12-04

- Added rudimentary mappings for the following devices:
  - AirPods Pro 2 (custom icon)
  - Samsung Galaxy Buds Live (custom icon)
  - Bose Quiet Comfort 35 II
  - Sony WH-1000XM4 (battery level)
  - UGREEN HiTune X6 (custom icon and battery level)

## [QOL Improvements] - 2022-09-25

- Added 'Connect to' and 'Disconnect from' commands
- Added favorite devices functionality for quick connecting to specific devices
- Added option to close the window when successfully connecting to a device.

## [Custom device icons and W1/H1 support] - 2022-08-21

- Added custom icon for Apple W1/H1 devices
- Added battery level indicators for Apple W1/H1 devices
- Moved all AppleScript to separate files
- Added utility command for requesting device support
- Removed 'Open Bluetooth Preferences' command
- Updated screenshots to feature up-to-date UX
- Added @vladinski to contributors

## [Add battery level indicator and device address] - 2022-05-19

- Add battery level indicator for each connected Bluetooth device
- Add Bluetooth device address in menu

## [Features and improvements] - 2022-05-16

- Add smarter ordering to Bluetooth devices
- Improve icon of connected Bluetooth devices

## [Renamed command] - 2022-04-12

- Renamed command from 'Connect/Disconnect Bluetooth Devices' to 'Manage Bluetooth Connections'

## [Added Toothpick] - 2022-04-05

- Initial release
