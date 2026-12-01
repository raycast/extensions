# boxd for Raycast

Manage boxd machines from Raycast — browse, create, control lifecycle, open desktop or console, and connect from your terminal.

## Install

1. Install [Raycast](https://raycast.com) on macOS or Windows.
2. In the Raycast Store, install **boxd**.
3. Add your [API key](#setup).

## Setup

| You need                    | For                       |
| --------------------------- | ------------------------- |
| **API key** (`bxd_…`)       | All commands              |
| **boxd CLI** on your `PATH` | **Open in Terminal** only |

**API key** — Raycast Settings → Extensions → **boxd** → **API Key**.

Create a key:

```sh
boxd auth keys create raycast
```

Or in the [boxd console](https://app.boxd.sh).

**CLI** — Install from [boxd.sh](https://boxd.sh), then:

```sh
boxd auth login
```

If the key or endpoint is wrong, commands show an error with a shortcut to open preferences.

## Commands

| Command            | Description                               |
| ------------------ | ----------------------------------------- |
| **List Machines**  | Browse, access, and manage your machines. |
| **Create Machine** | Create a new machine.                     |

## List Machines

Search by name. Pick a region from the search bar to filter, or show all regions. Rows show domain, status, and region; hover the globe accessory for the public URL.

The action panel has **Access**, **Manage** (when actions apply), and **Commands**.

### Access

| Action           | When                              | macOS | Windows  |
| ---------------- | --------------------------------- | ----- | -------- |
| Open in Console  | Always                            | —     | —        |
| Open Desktop     | Desktop URL available             | `⌘D`  | `Ctrl+D` |
| Open in Terminal | Running, suspended, or hibernated | `⌘T`  | `Ctrl+T` |
| Copy URL         | Public URL available              | `⌘U`  | `Ctrl+U` |
| Copy Name        | Always                            | `⌘N`  | `Ctrl+N` |

**Open Desktop** opens the machine desktop in your browser. **Open in Console** opens the machine page in the boxd web console.

### Manage

Available actions depend on status:

| Status                          | Actions                        |
| ------------------------------- | ------------------------------ |
| Running                         | Pause, Hibernate, Stop, Reboot |
| Suspended                       | Resume, Stop                   |
| Hibernated                      | Wake                           |
| Stopped or failed               | Start                          |
| Pending, starting, or migrating | Stop                           |

**Delete** is available for any machine except one in `destroyed` status.

| Action    | When                                                | macOS | Windows        |
| --------- | --------------------------------------------------- | ----- | -------------- |
| Pause     | Running                                             | `⌘⇧P` | `Ctrl+Shift+P` |
| Resume    | Suspended                                           | `⌘⇧R` | `Ctrl+Shift+R` |
| Hibernate | Running                                             | `⌘⇧H` | `Ctrl+Shift+H` |
| Wake      | Hibernated                                          | `⌘⇧W` | `Ctrl+Shift+W` |
| Stop      | Running, suspended, pending, starting, or migrating | `⌘⇧X` | `Ctrl+Shift+X` |
| Start     | Stopped or failed                                   | `⌘⇧S` | `Ctrl+Shift+S` |
| Reboot    | Running                                             | `⌘⇧R` | `Ctrl+Shift+R` |
| Delete    | Not destroyed                                       | `⌘⇧D` | `Ctrl+Shift+D` |

Resume and Reboot share a shortcut; they are never offered on the same machine.

### Commands

| Action         | macOS | Windows        |
| -------------- | ----- | -------------- |
| Create Machine | `⌘⇧N` | `Ctrl+Shift+N` |
| Refresh list   | `⌘R`  | `Ctrl+R`       |

## Open in Terminal

Runs the boxd CLI for the selected machine (ID and region when present):

```sh
boxd machine connect --region <region> <machine-id>
```

Suspended and hibernated machines resume or wake when the connection opens. Start a stopped machine before connecting.

| Platform | Opens                                                       |
| -------- | ----------------------------------------------------------- |
| macOS    | **Terminal**                                                |
| Windows  | **Windows Terminal** if installed, otherwise **PowerShell** |

If the CLI is missing or not authenticated, the terminal opens and shows the CLI error.

## Create Machine

Set an optional name (boxd picks one if blank), region or organization default, Linux or Windows, size or organization default, and whether the machine is isolated.

## Preferences

| Preference   | Required      | Default                | Purpose                                                                  |
| ------------ | ------------- | ---------------------- | ------------------------------------------------------------------------ |
| API Key      | Yes           | —                      | Authenticates with boxd.                                                 |
| API Base URL | Yes (default) | `https://boxd.sh:9443` | API endpoint. Console links use the matching `app.` host (port omitted). |

## License

MIT — see [package.json](package.json).
