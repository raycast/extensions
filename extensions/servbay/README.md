# ServBay for Raycast

Monitor and control your local [ServBay](https://www.servbay.com) development environment from Raycast, without opening the ServBay app.

## Requirements

- macOS
- ServBay installed (default location: `/Applications/ServBay`). If it lives elsewhere, set **ServBay Install Path** in the extension preferences.

If ServBay is not installed, every command shows a short message instead of failing.

## Commands

| Command | What it does |
| --- | --- |
| ServBay Services | List services with status, RAM, ports and logs. Start, stop, restart or uninstall a service package. |
| Start Database Stack | Start every installed database service (MySQL, PostgreSQL, MariaDB, MongoDB). |
| Stop Database Stack | Stop every running database service. |
| Stop All Services | Stop every running ServBay service. |
| ServBay Databases | Browse local PostgreSQL and MySQL databases, create new ones, copy connection URLs and env blocks, and drop databases (with confirmation). |
| ServBay Runtimes & Ports | Show installed CLI runtimes (PHP, Node.js, Bun, Go and others), update packages, and check which process holds a dev port. |
| ServBay Websites | List local sites, open them in the browser, show the root folder, enable or disable a site, delete a site (files are kept). |
| ServBay Backups | Back up websites, databases (MySQL, MariaDB, PostgreSQL), SSL certificates or configuration, restore a backup, and see the auto backup schedule. |
| ServBay Diagnostics | Run ServBay diagnostics and review failing checks for ports, DNS, certificates, packages and services. Account details are never shown. |
| ServBay Menu Bar | Running service count and RAM in the menu bar, with quick start and stop controls. |

## How it talks to ServBay

Most actions (status, start, stop, restart, logs) use the `servbayctl` script bundled with ServBay and work headless, even when the ServBay window is closed.

A few actions go through the ServBay MCP bridge: websites, backups, diagnostics, creating a MySQL database without a password, updating packages, and uninstalling packages. For these the extension launches ServBay in the background if the bridge is not running.

## Preferences

- **ServBay Install Path** and **ServBay App Path**: only needed for non-default installs (`/Applications/ServBay` and `/Applications/ServBay.app`).
- **PostgreSQL User**: defaults to your macOS username, which is what ServBay uses.
- **PostgreSQL Password**: defaults to the ServBay default.
- **MySQL User / Password**: used for direct SQL database creation. Leave the password empty to create databases through the ServBay MCP bridge.
- **Menu Bar Visibility**: optionally hide the menu bar icon while no service is running.

Uninstalling a package keeps database data directories on disk.
