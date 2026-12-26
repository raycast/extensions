# Eject USB Drives Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Released version 1.0.0 of the Eject USB Drives extension.

### Features

- Safely eject USB storage devices and SD cards from Raycast.
- Support USB flash drives, external hard drives, external SSDs, and SD cards.
- Detect devices and request ejection through PowerShell and C# calls to the Windows API.
- Skip system disks, boot disks, shared devices, and devices whose safety cannot be confirmed.
- Show ejection results and failure reasons in the HUD.

### Tests

- Added device detection and ejection verification scripts.
- Added support for collecting device inventories, running ejection tests, and generating test reports.
- Recorded hardware acceptance results and scenarios that still require validation.

### Documentation

- Added English and Simplified Chinese README files.
- Documented usage, supported devices, safety restrictions, and validation status.
- Added language-switching links and matching Hero images.

### Chore

- Configured the extension development environment.
- Added Raycast, TypeScript, ESLint, and build configuration.
