# UniGetUI

Manage software updates, installed packages, catalog search, active operations, and package managers through your local **UniGetUI** instance on Windows and macOS.

## Requirements

- **[UniGetUI](https://www.marticliment.com/unigetui/)** installed and running locally (GUI or headless session).
- **UniGetUI 2026.3+** is recommended for the full local IPC API (`/uniget/v1/...`), enabling package search, installed package management, live operations queue and output logs, ignored update rules, and manager/source administration.
- **UniGetUI 2026.1 / 3.x** is supported via automatic fallback to the legacy Widgets API on `localhost:7058` for listing and applying updates in **Software Updates** and opening UniGetUI.
- Make sure UniGetUI's local background/IPC API is enabled in UniGetUI settings. All communication stays strictly on your local machine over a named pipe, Unix socket, or localhost TCP.

## Commands

- **Software Updates**: List available updates across all enabled package managers, filter by manager, inspect package metadata and release notes, view or manage ignored update rules, and upgrade one package, one manager, or all packages. Also works on UniGetUI 2026.1 / 3.x via legacy fallback.
- **Installed Packages**: Browse and filter installed applications and tools across WinGet, Scoop, Chocolatey, Homebrew, npm, Cargo, Pip, .NET Tool, PowerShell, Bun, and more. Inspect details and installable versions, install a specific version, reinstall, repair, or uninstall packages.
- **Search Packages**: Search across UniGetUI catalogs with live manager filtering, inspect package details and available versions, install the latest or a specific version, or download installers.
- **Operations & History**: Monitor active queued, running, failed, or finished operations, inspect live console output logs, retry failed operations (normal, elevated, or without hash check), reorder queued jobs, cancel running operations, and browse operation history.
- **Managers & Sources**: Check manager readiness, health diagnostics, and package counts, reload or toggle package managers, toggle update notifications, manage configured sources, and open or navigate the UniGetUI window.

## Preferences

| Preference | Default | Description |
| --- | --- | --- |
| Connection Transport | Auto-Detect | Automatically connects to running UniGetUI 2026.3+ IPC sessions and falls back to the legacy Widgets API when needed. |
| Local TCP Port | `7058` | Localhost TCP port used for TCP IPC mode or the legacy Widgets API. |
| Named Pipe or Socket Path | *(Auto)* | Optional override for the Windows named pipe name (`UniGetUI.IPC`) or macOS Unix socket path. |
| UniGetUI Configuration Folder | *(Auto)* | Optional path to UniGetUI's `Configuration` folder containing `IpcApiEndpoints` or `CurrentSessionToken` (useful for portable installs). |
| Search Result Limit | `50` | Maximum number of packages returned per **Search Packages** query (`25`, `50`, or `100`). |
| Detail Split Pane | Off | Show the right-hand package detail pane automatically in **Software Updates** and **Installed Packages**. |

## Safety & Privacy

- All API calls stay local to your machine (`\\.\pipe\UniGetUI.IPC`, `/tmp/UniGetUI.IPC`, or `127.0.0.1`).
- Session authentication tokens are read from UniGetUI's local configuration directory in memory only and are never written to Raycast's plaintext disk cache.
- Destructive actions (uninstall, repair, update all, cancel operation, disable manager, remove source, or non-reload maintenance actions) require confirmation before execution.
