# Eject USB Drives for Raycast on Windows

Run **Eject All USB Drives and SD Cards** in Raycast to immediately request safe ejection of all supported USB drives and SD cards in USB readers. The HUD shows how many were ejected, skipped, failed or unconfirmed. With no candidates it shows `No USB drives or SD cards to eject`.

## Build and verify

Use npm with support for `allowScripts` and `strict-allow-scripts` (tested with npm 11.21.3). Only `esbuild` is approved to run an install script. To use PowerShell 7 for npm scripts, set `$env:npm_config_script_shell = 'pwsh'` in the current session. The Rust helper uses Windows PowerShell 5.1 for CIM inventory and Windows APIs for device operations.

Run `npm ci` from the extension root to install the locked dependencies.

- `npm run dev` registers the development command and displays reports.
- `npm run build -- -o dist/index.js` writes the build to the `dist/index.js` directory. `npm exec -- ray bundle -o dist/eject-usb-drives.rayext` builds and packages the extension locally.
- `pwsh -NoProfile -File ..\..\tools\eject-usb-drives\inventory.ps1` saves the current disks, decisions, keyboard, hub, reader and AV adapter status and recent events under `.verification/<timestamp>/inventory.json`. This is the read-only command. The event window defaults to the preceding two minutes. Use `-Since <start> -Until <end>` for a specific window. Hardware state is sampled at capture time. The JSON includes local device identifiers.
- `pwsh -NoProfile -File ..\..\tools\eject-usb-drives\test-windows.ps1` simulates disk snapshots, system calls and observations. It checks the exact request targets and order. Run `npm exec -- tsc --noEmit false --rootDir src --outDir .verification/compiled` followed by `node ..\..\tools\eject-usb-drives\test-report.cjs` to check the compiled report with mock Raycast and process APIs. Run `npm run lint` and `npm run typecheck` as well.
- Keep the development console open during acceptance. The command logs the target ID, time, native return code, veto when applicable and observed completion.

Run `pwsh -NoProfile -File ..\..\tools\eject-usb-drives\publish.ps1` from a clean working tree to open or update the Raycast Store pull request. The script runs the official CLI in a temporary copy of the extension's tracked files, keeping local device reports in `.verification/` out of the submission.

## Technical choices

| Decision | Comparison and observed difference | Implementation |
| --- | --- | --- |
| Candidates | DriveType 2 found the live HIKSEMI. A removable-media filter missed the simulated fixed UASP SSD. The hotplug query returned media and device flags for HIKSEMI and cleared flags for NVMe. The medium product query returned error 1 on HIKSEMI. | Match Win32_DiskDrive and MSFT_Disk by number and instance path. Verify USB storage service, external status, removability, relations and boot/system flags. Use model and product hints for flash media, including the measured HIKSEMI model and VID/PID. Ambiguous removable media are skipped. Generic names may hide a reader or a flash drive. |
| Unit of work | Two simulated SSD volumes produced two volume entries and one independent storage node. Two disks sharing a function yielded zero requests. | Group on the direct PnP parent and recheck identity, partition count, volume set and topology immediately before each request. |
| Device target | The existing read-only parent prototype and PnP properties agreed. The HIKSEMI parent had one child. Its upstream hub also hosted an AV adapter. | Request CM_Request_Device_EjectW on the independent USBSTOR or UASPStor device. Skip composite interfaces, shared nodes and unknown relations. A veto ends that request and the batch continues. |
| Card target | The installed Realtek reader was empty. Simulation selected one identifiable SD volume and skipped reader-only identification. | Verify the volume handle's disk number, lock the single volume and issue IOCTL_STORAGE_EJECT_MEDIA. Require the reader to remain started and the medium to disappear. Access or lock failures end that attempt. |
| Completion | Windows returned zero twice for one physical disappearance. A simulated accepted request with a visible disk stayed unconfirmed. | Require code zero and disappearance of the disk instance. If the target disk number is still listed without a PNPDeviceID, report removal as unconfirmed. Observe up to five times at 300 ms intervals. A delayed removal may remain unconfirmed. Use event logs for independent verification. |

## Acceptance on 2026-12-22 (UTC+08:00)

- **Physical USB drive, development helper.** The authorized HIKSEMI changed letters from E to D. Its serial and PnP ID matched. At 03:13:00.639 the batch requested its USB storage parent once. Partition/Diagnostic event 1006, record 111 at 03:13:00.681 matched disk 1, serial, parent and capacity zero. Only the internal boot/system NVMe remained at 03:13:27. During diagnosis I made a redundant direct request against that same stopped target around 03:24:27. It returned zero with no additional removal. The final planner was replayed offline using the disk capture and a separate successful node inspection. The live removal preceded the final helper changes.
- **Peripheral evidence.** HIKSEMI and the AV adapter occupied different ports on the same hub. Four keyboard nodes were elsewhere. Five channels covering 03:12:50–03:25:15 yielded only the partition event. Later PnP checks showed started devices, arrival times before the test and empty removal timestamps. Continuous display and input were unmeasured. A brief interruption remains possible.
- **Real Raycast command, empty inventory.** Raycast 2.18.1 logged one `openCommand` event for the extension at 04:25:45. Windows PowerShell event 400 record 5605 identified the installed Rust helper. The console reported `no-target` with zero results. The host exited with code 0 at 04:25:46. Before and after captures contained only disk 0. The HUD text was checked in the mock.
- **Simulations.** All 16 Windows scenarios passed. A mixed report passed through the built entry with mock Raycast and process APIs in one invocation and reported one successful ejection, one skipped device and one failure. Physical multi-device execution and card removal remain pending.

## Reproduce the outstanding hardware checks

1. Identify each authorized target by serial, instance ID, disk number and volumes. Record every device to keep, the actual dock ports and the parent chain. Capture a read-only inventory and compare its decisions with that list. Run a live test only with authorized eligible targets attached.
2. For the dual-volume case, connect an authorized two-volume USB SSD and keyboard to the same dock. Start a timestamped, known input sequence on the physical keyboard before launch and keep it going through at least 30 seconds after completion. Check the received sequence and timing for gaps. Keep an active display signal under observation if present. Run **Eject All USB Drives and SD Cards** once. Expect one request, both volumes gone, and continuous input and display.
3. For the veto case, attach two independent authorized drives. Keep a test file open with exclusive access on the first drive. Run once and verify a nonzero response, the first disk still present and the second removed. Release the handle. A run where Windows accepted both requests leaves the veto case pending.
4. For the card case, use an authorized single-volume SD card in a USB reader. Verify a media-only request, no media after completion, the same started reader and successful subsequent card detection. Check the skipped reason for an ambiguous reader.
5. For the empty case, run once with only internal disks and check the HUD and zero requests. For every case, compare console timestamps and target IDs against both inventories, device events, last arrival/removal timestamps and the continuous functional record. Any unrelated restart, lost input or display interruption fails acceptance. An empty event channel alone cannot establish continuity.

[Raycast manifest](https://developers.raycast.com/information/manifest) · [CLI](https://developers.raycast.com/information/developer-tools/cli) · [HUD](https://developers.raycast.com/api-reference/feedback/hud) · [Windows device ejection](https://learn.microsoft.com/en-us/windows/win32/api/cfgmgr32/nf-cfgmgr32-cm_request_device_ejectw) · [USB classes](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/supported-usb-classes) · [Volume lock](https://learn.microsoft.com/en-us/windows/win32/api/winioctl/ni-winioctl-fsctl_lock_volume) · [Media ejection](https://learn.microsoft.com/en-us/windows/win32/api/winioctl/ni-winioctl-ioctl_storage_eject_media)
