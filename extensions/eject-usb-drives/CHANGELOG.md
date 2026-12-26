# Eject USB Drives Changelog

## [Initial Release] - {PR_MERGE_DATE}

- Add the `Eject All USB Drives and SD Cards` command to process all eligible targets on Windows in one run.
- Summarize `ejected`, `skipped`, `failed`, and `unconfirmed` results in the Raycast HUD, including reasons for skipped or failed targets.
- Continue processing independent targets when Windows blocks one target.
- Support USB flash drives, external USB hard drives, USB SSDs, and SD cards in USB card readers that Windows recognizes as external removable storage.
- Merge multiple volumes on the same device into one target.
- Recheck device identity and volume layout before requesting ejection, then confirm whether the device or media was removed.
- Eject identifiable single-volume SD cards separately with administrator privileges when required.
- Skip system disks, boot disks, shared or composite device nodes, and devices whose safety cannot be verified.
