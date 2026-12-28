# Disk Volumes Changelog

## [Verify Selected Volume] - {PR_MERGE_DATE}

- Run a diagnostic check on a mounted APFS volume and view its output without requesting repairs.
- Hide the macOS Recovery mount from the volume list.

## [Fixes] - 2024-08-27

- Upgraded Raycast dependencies to fix `failureToastOptions` for `useExec`: [raycast/utils#40](https://github.com/raycast/utils/pull/40)

## [Initial Version] - 2024-07-24

- Adds "Create Volume" command to create APFS encrypted and case-sensitive volumes with extra features like symlinks etc.
- Adds "Show Volumes" command to get details for volumes and perform operations.
