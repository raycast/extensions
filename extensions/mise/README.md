# Mise

Raycast commands for [mise](https://mise.jdx.dev) (mise-en-place), the polyglot dev-tool version manager by [jdx](https://github.com/jdx/mise): search, install and upgrade the tools it manages, and run its tasks, from Raycast.

## Requirements

mise must be installed. The extension looks for it at `~/.local/bin/mise`, `/opt/homebrew/bin/mise` and `/usr/local/bin/mise`, then asks your login shell. If none of those find it, set the **Mise Path** preference to the binary's absolute path.

Every mise command runs with your login shell's environment (`zsh -il` or `bash -il`, read once a day), so the `PATH` and exports such as `CARGO_HOME` from your `.zshrc` apply exactly as they do in a terminal.

Install mise with the one-liner from [mise.jdx.dev](https://mise.jdx.dev/getting-started.html):

```sh
curl https://mise.run | sh
```

## Commands

- **Search Tools** browses the mise registry and adds a tool to your global config (`mise use -g`).
- **Show Installed Tools** shows every installed tool and version, and can set the global version, upgrade, uninstall, or reveal the install directory. **Upgrade** on an Inactive tool installs the latest version with `--inactive` (mise 2026.5.5 or later), and mise removes the older installs that no config it knows of needs: a day later by default, or right away before mise 2026.8.15. If your config asks for a version of the tool that isn't installed, Upgrade installs that version instead.
- **Show Outdated Tools** lists the tools behind their latest version with Upgrade and Upgrade All, and shows the count as its own subtitle in Raycast's root search.
- **Manage Tasks** lists your global mise tasks and runs one in your terminal (`mise run --global <task>`), or runs it behind a toast and shows the captured output.

  On mise 2026.10.25 or later it can also create, edit and delete tasks. **Create Task** (⌘N) adds one to your global config with `mise tasks add --global`, from a name, a description and a run command. **Edit Task** (⌘E) changes the description or run command with `mise tasks set`, and **Delete Task** (⌃X) removes the task with `mise tasks rm` after you confirm. Edit and Delete act on the TOML file that defines the task, including files in `conf.d`, and are not offered for file tasks, which are scripts. mise quotes each word of the run command, so a command that needs the shell, such as one with a pipe, `&&` or `$VAR`, has to be wrapped as `sh -c '…'`. A task with several run commands keeps them; edit those in the file.

  Tasks with `tags` (mise 2026.11.2 or later) show them, can be found by them, and can be filtered with the tag dropdown. **Run Tagged Tasks in Terminal** runs every task with one of the task's tags (`mise run --tag <tag>`). A task that sets `mise_env` (mise 2026.12.17 or later) shows the config environment it runs in, such as `production`. On mise 2026.11.3 or later each task shows how its last run ended and its median duration over successful runs. From mise 2026.11.7 the task list includes that history. Earlier supported versions use `mise tasks history --summary`. mise keeps that history per directory, so it counts runs started from Raycast or from a shell in your home directory.
- **Tools Menu Bar** sits in the menu bar with the number of outdated tools, refreshed every twelve hours, and upgrades them with one click.
- **Upgrade All Tools** runs `mise upgrade` for every tool behind a progress toast, without opening a window.
- **Prune Unused Versions** runs `mise prune`, deleting installed versions that no config uses. When mise keeps an unused version, for example because a program is still running from it or a config that needed it can't be read, the toast names the version and the reason.
- **Clear Cache** runs `mise cache clear`. It is disabled by default; enable it in the extension's settings.

On mise 2026.11.12 or later, Show Outdated Tools and the Tools Menu Bar also list tools with known vulnerabilities in a **Vulnerable** section above the outdated tools, from `mise audit`. The warning icon is red for high or critical severity, orange for medium and yellow for low or unrated. Each entry shows its advisory count, its highest severity and, when every advisory names a fixed release, the first version that fixes them all. **Show Advisories** lists them with links, and **Upgrade Vulnerable Tools** runs `mise upgrade --vulnerable`. When a tool is still vulnerable afterwards, the toast names it and, if a version outside its configured range may help, offers **Upgrade Past Range** (`--bump`). The menu bar count stays the outdated count.

With **Include inactive tools** on and mise 2026.12.19 or later, the check also covers installed versions your global config doesn't use. Show Outdated Tools marks them **Inactive**, and **Upgrade Vulnerable Tools** installs the latest version of those tools in a second run with `--inactive`. mise keeps a replaced version for a day by default, so it stays in the Vulnerable section until then, or until you run **Prune Unused Versions**. A version another config still needs stays.

On mise 2026.12.9 or later, Show Outdated Tools also lists the tools in your global config that mise's registry marks as deprecated, in a **Deprecated** section below the outdated tools, even when they're up to date. Each entry shows mise's reason and, when it names one, the replacement. **Show Message** shows the whole reason, **Copy Message** copies it and **Copy Replacement Command** copies `mise use -g <tool>` for you to run. The old tool stays in your config, and in this section, until you remove it. The section doesn't change the outdated count.

When a newer mise is out, Show Outdated Tools and the Tools Menu Bar show **mise &lt;version&gt; available** at the top. It needs mise 2026.10.22 or later, which reports the latest release in `mise version --json`; older releases, or mise offline, show nothing. The update command depends on how mise was installed, because `mise self-update` refuses Homebrew installs:

- A Homebrew install (the binary or its symlink target is under `/opt/homebrew` or `/usr/local/Cellar`, or inside `Cellar/mise/`) runs `brew upgrade mise`.
- A `mise.run` install (`~/.local/bin/mise`, or `$MISE_INSTALL_PATH`) runs `mise self-update --yes`.
- Anything else opens the [install docs](https://mise.jdx.dev/installing-mise.html).

The command opens in your **Terminal Application**, so you see its output. Copy Command copies it instead; in the menu bar, hold ⌥ to show it.

All commands work on your global mise configuration, which is what applies when no project config is active.

The extension runs mise from your home directory by default, so a `~/mise.toml` or a `MISE_<TOOL>_VERSION` variable would otherwise count as config. Manage Tasks passes `-g` to `mise tasks ls`. On mise 2026.12.8 or later it also passes `--global` to `mise run` when it runs a single task, so the task you pick runs even if your terminal opens in a project with a task of the same name. A dependency the project redefines still runs the project's version. **Run Tagged Tasks in Terminal** runs without `--global`, which mise doesn't accept with `--tag`, and older mise releases use `mise run <task>`. For configured tools, the extension passes `--global` to `mise outdated` and `mise upgrade` on mise 2026.10.7 or later. Older mise releases run without it.

### Review a failed upgrade

mise can install binaries and print an upgrade summary before it finishes checking the lockfiles. A signer change can leave the old versions active for the whole batch.

- In Raycast, choose **Copy Logs** for the full error or **Review Repair** to inspect the change. The confirmation shows the lockfile, both signer identities and the command Raycast will retry.
- After a failure in Terminal or a HUD notification, open **Show Outdated Tools**, select the affected tool and press ⌘K → **Review Upgrade Repair**. This retries just that tool. Run **Upgrade All** again for the remaining updates.

Check the signer change with the publisher before choosing **Back Up, Repair and Retry**. Raycast only offers this repair for a single `latest` Packslip entry in a standard global lockfile when the new signer is already [pinned by mise](https://mise.jdx.dev/dev-tools/backends/packslip.html#pinned-signers). It never resets pins. After confirmation, mise generates a replacement in a temporary directory. Raycast checks the version, signer, repository ID and platforms, saves a timestamped `.bak` beside the lockfile and replaces only the reviewed entry. Cancel leaves the lockfile untouched.

If an upgrade leaves a newly locked tool missing, **Review Repair** can offer **Install Locked Version**. This runs `mise install --locked` for that tool after confirmation.

## Widget

**Tool Updates** shows your tool counts at the top of Root Search. Add it from **Manage Widgets** in Raycast.

- **Vulnerable** is the number of tool versions with known vulnerabilities, from `mise audit`. It needs mise 2026.11.12 or later.
- **Outdated** is the number of tools behind their latest version, the same count as the Tools Menu Bar.
- **Couldn't Check** appears when mise couldn't check some tools, for example while you're offline. It needs mise 2026.10.24 or later.

Press Enter to open Show Outdated Tools. The card's other actions are **Refresh** and, when something is outdated, **Upgrade All**, which runs in Show Outdated Tools.

The widget follows the **Upgrade past the configured range** and **Include inactive tools** preferences. It reuses its counts for up to an hour, or five minutes when a check failed or left tools unchecked, and checks again after you change tools from Raycast. After changing tools or your config outside Raycast, use **Refresh**. A **?** means that check failed, and a clock marks a count that is out of date; hover either one for details.

## Raycast AI

The extension bundles an Agent Skill, **Global Tools and Tasks** (`skills/mise-global-tools/SKILL.md`). Mention it in AI Chat to ask how to add, pin, upgrade or prune tools and run global tasks. It explains the mise commands involved and points you to the command above that runs them.

Raycast AI can also run mise for you. Mention **@mise** in AI Chat to use these tools:

| Tool | Runs | Asks first |
| --- | --- | --- |
| List Tools | `mise ls` | No |
| List Outdated Tools | `mise outdated`, as Show Outdated Tools does | No |
| List Tasks | `mise tasks ls -g` | No |
| Run Task | `mise run --global <task>` (`mise run <task>` before mise 2026.12.8), for a global task only | Yes, showing every command the run executes, its dependencies' included, from `mise run --dry-run` |
| Use Tool Globally | `mise use -g <tool>@<version>` | Yes, showing the command |
| Upgrade Tools | `mise upgrade` for one tool or every outdated one, with `--global` and the **Upgrade past the configured range** preference; replaced versions stay installed | Yes, showing the command |

The tools run mise the way the commands do: the same binary, your login shell's environment, the home directory and only the global config. Like Manage Tasks, Run Task starts mise in the home directory, so a dependency that `~/mise.toml` redefines runs that version; the approval shows the commands mise will actually run. A task runs without a terminal, so it can't ask for input, and it stops after 10 minutes. List Tasks shares each task's commands with Raycast AI; the tools don't read your mise environment variables.

## Preferences

- **Mise Path** points at the binary when automatic detection fails.
- **Terminal Application** is where **Run in Terminal** (⌥⌘T on a tool, an upgrade or a version) opens the same mise command instead of running it behind a toast. Ghostty, iTerm2 and Terminal are supported; anything else falls back to Terminal.
- **Upgrade past the configured range** adds `--bump` to `mise upgrade` and `mise outdated`, rewriting the version in your config.
- **Include inactive tools** also checks tools with no active version for updates. When the latest version is missing, the list labels the tool **Inactive**. Upgrade All runs the configured upgrade first, then upgrades those tools by name with `--inactive`. Keeping an older install alongside the current one won't list the tool as outdated. On mise 2026.12.19 or later it also adds inactive installs to the vulnerability check.
- **Remove the tool from config when uninstalling a configured version** runs `mise unuse` on the config file instead of `mise uninstall`. mise keeps the version installed when another config still needs it or a program is running from it, and the toast says why.
- **Parallel Jobs** passes `-j <n>` to `mise use` and `mise upgrade`.
- **Show inactive tools in Show Installed Tools** toggles the Inactive section.
- **Close window after actions** closes Raycast when an install, upgrade or uninstall starts and shows the result as a HUD.
- **Log mise commands to the console** prints every mise command line, exit code and duration to the extension's console.
- **Search Tools › Show details panel by default**, **Prune Unused Versions › What to prune** (`--tools` or `--configs`) and **Upgrade All Tools › Uninstall replaced versions** (`--prune`) are set on their own command.
