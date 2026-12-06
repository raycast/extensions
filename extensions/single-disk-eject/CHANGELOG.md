# Single Disk Eject Changelog

## [Fix empty Ignored Volumes entries on Windows] - {PR_MERGE_DATE}

- Skip blank entries in Ignored Volumes (e.g. a trailing comma) so they no longer hide every removable drive on Windows

## [Trim Ignored Volumes] - 2026-12-01

- Trim each Ignored Volumes entry so "Macintosh HD, Recovery" hides every listed volume on macOS

## [Windows Ejection Rework] - 2026-04-20

- Replaced deprecated `wmic` command with PowerShell/CIM cmdlets that should work on all modern Windows versions
- Overhauled the ejection logic to better align with native Windows hardware removal behavior
- Improved compatibility across a wider range of removable devices, like SD cards and Docks

## [Dependency update] - 2026-03-08

- Updated dependencies
  - Updated to Node.js 22 and latest Raycast API (v1.103.10)
  - Migrated to new Toast and Action APIs
- Minor error handling improvements

## [Windows Support] 2026-01-09

- Added windows support with a C# helper (compiles at runtime) and PowerShell


## [Bug Fix] 2023-11-10

- Fixed bug that incorrectly reported a disk as ejected when it was not.
  - Previously if you attempted to eject a disk that was in use, the extension falsely replied that it was ejected, but the volume was still mounted. This bug has been fixed now and the extension will correctly report that there was an error when ejecting a disk.

## [Bug Fix] 2022-08-03

- Fixed bug introduced in previous version where it required preferences to be set
  - No longer required to include a list of ignored volumes

## [Improvements and Bug Fix] 2022-07-29

- Added ability to store list of ignored volumes in Raycast Preferences
- Fixed bug wherein long-running ejection could show completion falsely

## [Added Single Disk Eject] 2021-11-18

Initial version of the extension
