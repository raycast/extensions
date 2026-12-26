# Eject USB Drives Changelog

## Eject USB Drives 1.1.0 - Migrate USB Device Ejection Implementation and Organize Development Tools

### refactor: Migrate device ejection logic to Rust

- Removed the PowerShell and C# helper programs.
- Added a Rust module invoked by the Raycast command.
- Updated result parsing to support Rust return values.

### refactor: Organize verification and release scripts

- Moved the device inventory, Windows verification, test report and release scripts to the shared tools directory.
- Removed legacy scripts and helper resources from the extension directory.
- Removed unused package scripts.

### docs: Update the English and Chinese READMEs

- Updated descriptions of helper programs, error messages and environment requirements.
- Removed the old hardware validation status descriptions.

### chore: Update the TypeScript configuration

- Added `raycast-env.d.ts` to the TypeScript compilation scope.

## Eject USB Drives 1.0.0 - Initialize the Raycast Extensions Repository and Add the Eject USB Drives Extension

### feat: Safely Eject USB Storage Devices and SD Cards from Raycast

- Supports USB flash drives, external hard drives, external SSDs, and SD cards.
- Uses PowerShell and C# to call the Windows API to detect devices and eject them.
- Skips system disks, boot disks, shared devices, and devices whose safety cannot be confirmed.
- Shows ejection results and failure reasons in the HUD.

### test: Add Device Detection and Ejection Verification Scripts

- Supports collecting device inventories, running ejection tests, and generating test reports.
- Records hardware acceptance results and scenarios that still require validation.

### docs: Add English and Chinese READMEs

- Describes usage, supported devices, safety restrictions, and validation status.
- Adds language-switching links and matching Hero images.

### chore: Configure the Extension Development Environment

- Adds Raycast, TypeScript, ESLint, and build configuration.
