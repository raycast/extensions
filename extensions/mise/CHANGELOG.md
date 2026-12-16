# Mise Changelog

## [mise 2026.12 Support] - {PR_MERGE_DATE}

- With **Include inactive tools** enabled, Show Outdated Tools and the menu bar show the configured version even when older installs are still on disk. Upgrade All, including in Terminal, skips redundant upgrades of those older copies.
- Upgrade progress now shows when mise is verifying downloads or finishing the upgrade. The list refreshes even after a failed upgrade.
- **Review Repair** shows the signer change blocking an upgrade. With your confirmation, Raycast can back up the lockfile, regenerate the affected entry against an existing Packslip pin and retry. After a Terminal failure, use **Review Upgrade Repair** in Show Outdated Tools.
- When a global upgrade reports a tool as upgraded but its locked version is missing, Raycast offers to install it after confirmation.
- Show Outdated Tools leaves out the skills mise 2026.12.4 lists next to tools, which Upgrade can't take by name. If only skills fail, **Upgrade All** still runs the inactive upgrades in Raycast and Terminal and reports the failed skills.
- On mise 2026.11.15 or later, which removed the `ubi` backend, Installed Tools lists `ubi:` tools from your config under **Needs Attention**. **Switch to github:** adds the `github:` tool at the same version and removes the `ubi:` one. If the replacement already exists, a separate confirmation offers to remove only the old request and keep the existing settings. Search Tools searches `github:` for a `ubi:` query.
- The Vulnerable section shows each tool's highest CVSS score next to its severity (mise 2026.12.0 or later), lists advisories highest score first, and can open the config file that requested the version.
- When mise 2026.12.0 or later can't read a config because it still uses syntax that release removed (`env.mise.*`, or `value` or `values` in a `_.file`, `_.path` or `_.source` table), every view, the Tools Menu Bar and the operation toasts name the config file, the syntax and its replacement. The views and menu bar link to the file and the mise docs. The toast offers **Open Config File** and **Copy Logs**.
- With **Close window after actions** on, the HUD after a failed or partly done operation now says why, such as mise's error or the config fix, instead of only "Upgrading jq failed".
- Manage Tasks reads run history from the task list on mise 2026.11.7 or later, which saves a mise call. Tasks whose run steps call other tasks or run scripts in parallel no longer show an empty command, and Edit Task leaves those steps alone.

## [Vulnerability Audit] - 2026-11-25

- Show Outdated Tools lists installed tools with known vulnerabilities in a **Vulnerable** section above the outdated ones (mise 2026.11.12 or later). Each warning icon is colored by the highest severity: red for high or critical, orange for medium, yellow for low or unrated. Each row shows the advisory count, the highest severity and the first version that fixes them all, when the advisories name one. **Show Advisories** lists them, with a link to each.
- **Upgrade Vulnerable Tools** upgrades only the affected tools. When a tool has no newer version in its configured range, the toast names it and offers **Upgrade Past Range**.
- The Tools Menu Bar lists vulnerable tools first, with the same colored warning, and counts them in its tooltip.

## [Task Tags and Run History] - 2026-11-19

- Manage Tasks shows task tags (mise 2026.11.2 or later), filters by them, and runs every task with a tag in the terminal.
- Manage Tasks shows how each task's last run ended and its median duration (mise 2026.11.3 or later).
- The Raycast AI skill covers task editing, tags, run history and npm provenance checks.
- Raycast AI can list installed and outdated tools and global tasks, and, after you confirm, run a global task, add a tool to the global config or upgrade tools.

## [Global Task Editing, Update Notice and Raycast AI Skill] - 2026-11-09

- Manage Tasks can create, edit and delete global tasks on mise 2026.10.25 or later.
- Show Outdated Tools and the Tools Menu Bar show when a newer mise is out, and offer the update command that matches how mise was installed.
- Tools that mise couldn't check for updates are listed instead of being reported as up to date.
- Tools whose requested version isn't installed now appear in Show Outdated Tools.
- Outdated checks, upgrades and the task list use only the global config, so a `~/mise.toml` or a `MISE_<TOOL>_VERSION` variable no longer leaks in. This needs mise 2026.10.7 or later for outdated checks and upgrades.
- Added a **Global Tools and Tasks** Agent Skill for Raycast AI.

## [Initial Version] - 2026-10-09
