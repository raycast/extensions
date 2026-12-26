
![弹出 USB 驱动器](https://raw.githubusercontent.com/MiPoNianYou/Raycast-Extensions/collection/Eject-USB-Drives/media/hero.zh-CN.svg)

<p align="center">
  <img src="https://img.shields.io/badge/README-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-F5A97F?style=for-the-badge&amp;labelColor=363A4F" alt="简体中文（当前 README）" />
  <a href="https://github.com/MiPoNianYou/Raycast-Extensions/blob/collection/Eject-USB-Drives/README.md"><img src="https://img.shields.io/badge/README-English-6E738D?style=for-the-badge&amp;labelColor=363A4F" alt="Switch to English README" /></a>
</p>

在 Windows 上用 Raycast 安全弹出受支持的 USB 驱动器和 USB 读卡器里的 SD 卡。

## 使用

先保存工作，关掉正在用外部驱动器的文件或应用。然后在 Raycast 里运行 **Eject All USB Drives and SD Cards**。命令会检查已连接的存储设备，逐个请求弹出符合条件的目标，并把结果显示在 HUD 里。HUD 是 Raycast 的结果提示。拔盘前先看 HUD。

一次运行会处理所有符合条件的目标。Windows 挡住其中一个请求时，其他互不影响的目标会继续处理。

## HUD 结果

| 结果 | 含义 |
| --- | --- |
| `ejected` | Windows 接受了请求，并观察到磁盘已移除。 |
| `skipped` | 目标没通过安全性或资格检查，HUD 会写明跳过原因。 |
| `failed` | HUD 会显示弹出失败的原因，或提示你关闭正在使用该驱动器的应用后重试。 |
| `unconfirmed` | 请求已被接受，但无法确认磁盘是否移除。拔盘前先在 Windows 里检查这个驱动器。 |

HUD 可以把计数合在一起显示，比如 `2 ejected, 1 skipped`。没有符合条件的目标时显示 `No USB drives or SD cards to eject`。扩展读不到已连接的驱动器时显示 `Could not check connected drives`。

## 支持的设备与安全性

Windows 把设备识别为外部可移动存储时，扩展可以处理 USB 闪存盘、外置 USB 硬盘和 USB SSD。USB 读卡器里一个可识别的 SD 卡卷也能弹出，读卡器本身继续运行。一台设备有多个卷时，按一个目标处理。

以下情况会被跳过：启动和系统存储、共享或复合设备节点、无法明确判断的可移动介质，以及可移动性或连接关系无法验证的设备。目标的身份或卷布局在请求前变了，也会跳过。设备正在使用时，Windows 可能拒绝弹出。

## 环境要求

- Windows
- Raycast
- Windows PowerShell 5.1（用于查询 Windows 存储清单）

## 许可证

MIT
