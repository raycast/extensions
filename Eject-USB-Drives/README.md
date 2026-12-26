
![Eject USB Drives](https://raw.githubusercontent.com/MiPoNianYou/Raycast-Extensions/collection/Eject-USB-Drives/media/hero.svg)

<p align="center">
  <img src="https://img.shields.io/badge/README-English-F5A97F?style=for-the-badge&amp;labelColor=363A4F" alt="English (current README)" />
  <a href="https://github.com/MiPoNianYou/Raycast-Extensions/blob/collection/Eject-USB-Drives/README.zh-CN.md"><img src="https://img.shields.io/badge/README-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-6E738D?style=for-the-badge&amp;labelColor=363A4F" alt="切换到简体中文 README" /></a>
</p>

Safely request ejection of supported USB drives and SD cards in USB readers from Raycast on Windows.

## Use it

Save your work and close files or apps that are using external drives. In Raycast, run **Eject All USB Drives and SD Cards**. The command checks connected storage, requests ejection for each eligible target, and reports the results in the HUD. Read the HUD before unplugging a drive.

The command processes all eligible targets in one run. If Windows blocks one request, it continues with other independent targets.

## HUD results

| Result        | Meaning                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------- |
| `ejected`     | Windows accepted the request and the disk was observed as removed.                                             |
| `skipped`     | The target failed a safety or eligibility check. The HUD includes a skip reason.                               |
| `failed`      | The HUD shows why ejection failed or suggests closing apps that use the drive before retrying.                 |
| `unconfirmed` | The request was accepted, but removal could not be confirmed. Check the drive in Windows before unplugging it. |

The HUD can show counts together, such as `2 ejected, 1 skipped`. With no eligible targets, it shows `No USB drives or SD cards to eject`. If the helper cannot check connected drives, it shows `Could not check connected drives`.

## Supported devices and safety

The extension handles supported USB flash drives, external USB hard drives and USB SSDs when Windows identifies them as external, removable storage. It can eject one identifiable SD card volume in a USB reader while leaving the reader running. A device with multiple volumes is handled as one target.

The extension skips boot and system storage, shared or composite device nodes, ambiguous removable media, and devices whose removability or connections cannot be verified. It also skips a target if its identity or volume layout changes before the request. Windows may block ejection while a device is in use.

## Verification status

All 16 simulated Windows scenarios pass. One HIKSEMI USB drive was physically removed using an earlier development helper, and a real Raycast run with no eligible targets issued zero ejection requests. Hardware validation remains incomplete for dual-volume USB SSDs, live multi-device batches, a real veto followed by continued processing, SD-card removal, and keyboard or display continuity on a shared dock.

## Requirements

- Windows
- Raycast
- Windows PowerShell 5.1, used by the bundled helper

## License

MIT
