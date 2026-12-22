<p align="center">
  <img src="assets/extension-icon.png" width="128" height="128" alt="Mole" />
</p>

<h1 align="center">Mole</h1>

<p align="center">
  Deep clean and optimize your Mac from Raycast.
  <br />
  A Raycast extension for <a href="https://github.com/tw93/mole">Mole</a>, the macOS system maintenance CLI.
</p>

## Screenshots

|           System Status            |           Clean System            |
| :--------------------------------: | :-------------------------------: |
| ![System Status](media/mole-1.png) | ![Clean System](media/mole-2.png) |

|           Analyze Disk            |           Optimize System            |
| :-------------------------------: | :----------------------------------: |
| ![Analyze Disk](media/mole-3.png) | ![Optimize System](media/mole-4.png) |

## Prerequisites

Mole (`mo`) must be installed on your system:

```bash
brew install mole
```

## System Status Widget

Open **Manage Widgets** in Raycast and add **Mole → System Status** to Root Search. CPU, memory, and primary disk usage stay together on the first page at every width. At half width, a second column shows the health score, memory pressure, and free disk space. At three-quarters or full width, a third column adds battery level, system power, and uptime.

On narrower cards, page through the remaining columns. A dash means a reading is unavailable. The widget refreshes every minute while visible and requests background updates at the same interval. This schedule is independent of the System Status command and Health Menu Bar settings. Select the widget and press Return to open **System Status**, or choose **Refresh** from the action menu.

## Commands

| Command                 | Description                                                                       |
| ----------------------- | --------------------------------------------------------------------------------- |
| **System Status**       | Real-time dashboard with health score, CPU, memory, disk, battery, and network    |
| **Clean System**        | Preview and remove caches, logs, and temporary files with streaming progress      |
| **Optimize System**     | Rebuild databases, refresh services, and optimize system performance              |
| **Uninstall App**       | Browse installed applications and move them to the Trash                          |
| **Analyze Disk**        | Browse folders sorted by size with drill-down navigation                          |
| **Purge Dev Artifacts** | Find and remove old node_modules, .next, dist, target, and venv folders           |
| **Clean Installers**    | Find and remove .dmg, .pkg, and .iso files from Downloads, Desktop, and Documents |
| **Touch ID for Sudo**   | Check status and toggle Touch ID for sudo authentication                          |
| **Update Mole**         | Update Mole to the latest version                                                 |
| **Health Menu Bar**     | Show system health score in the menu bar with CPU, RAM, disk, and battery summary  |

Raycast AI adds **Ask Mole** when this extension is installed. Ask it to open Clean System, Purge Dev Artifacts, Clean Installers, Uninstall App, or Optimize System. Review the command's preview and confirm the action in Raycast.

## Configuration

| Preference       | Scope         | Description                                                |
| ---------------- | ------------- | ---------------------------------------------------------- |
| Mole Binary Path | Extension     | Custom path to the `mo` binary (auto-detected by default)  |
| Refresh Interval | System Status | How often to refresh status data (3, 5, 10, or 30 seconds) |
| Default Path     | Analyze Disk  | Starting directory for disk analysis                       |
| Refresh Interval | Health Menu Bar | How often to refresh the health score in the menu bar    |

## Credits

This extension is a Raycast interface for [Mole](https://github.com/tw93/mole), created by [tw93](https://github.com/tw93). All system maintenance operations are powered by the Mole CLI. This extension is not affiliated with or endorsed by the original project.
