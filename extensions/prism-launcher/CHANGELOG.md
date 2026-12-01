# Prism Launcher Changelog

## [Fix] - {PR_MERGE_DATE}

- Fix the Join Server command crashing with "Something went wrong" by reading servers.dat with `nbtify` instead of `prismarine-nbt`

## [New Addition] - 2026-09-18

- Add command: Minecraft Screenshots – browse an instance's screenshots in a gallery, with actions to copy, save, open, show in Finder or delete

## [New Addition] - 2026-09-16

- Instances now show their Minecraft version and mod loader (Forge, NeoForge, Fabric, Quilt, ...) in the list
- Instances can be searched by version or loader

## [Bugfix] - 2026-08-06

Fixed broken icon on Windows

## [New Addition] - 2026-04-01

- Added support for showing live server status in the servers list

## [Fix] - 2026-01-09

- Removed workaround and moved to using app picker

## [Fix] - 2025-12-01

- Actual temp fix for windows
- Added loading state to prevent flashing of Prism Launcher not installed

## [Fix] - 2025-11-27

- Temporary fix for Windows
- Optimisation

## [New Addition] - 2025-11-24

- Added support for custom instance folders
- Added support for custom Prism Launcher installation paths
- Refactored code to use usePromise hook for better async handling

## [New Additions] - 2025-11-11

- Added windows support

## [Fix] - 2025-11-04

- Fixed an issue where favorite server were duplicated in the list

## [New Additions] - 2025-11-04

- Add command: Join Server – browse servers per instance and join directly
- Add command: Favorite Servers – view and manage favorite servers across all instances

## [Fix] - 2025-10-30

- Restructured the code to add more features in the future

## [New Additions] - 2025-06-10

- Extend readme with new features
- Change extension-icon to match the new Launcher icon

## [New Additions] - 2025-06-04

- Add 'Open Minecraft Folder in Finder' action to quickly access the Minecraft folder

## [New Additions] - 2025-05-23

- Add favorites functionality for instances
- Sort instances alphabetically

## [New Additions] - 2025-05-22

- Add 'Open Instance Window' action to control instance settings or install content

## [Fix] - 2025-05-21

- Fixed an issue where the extension did not use the correct folder for Prism Launcher instances and failed to locate the appropriate icon.

## [Fix] - 2024-03-18

- Fixed an issue where the extension looks for directories that are not Minecraft instances

## [Fix] - 2024-03-12

- Fixed a bug where the extension didn't work since the name has changed in the latest version

## [Initial Version] - 2023-12-30
