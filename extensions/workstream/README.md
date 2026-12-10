# Workstream for Raycast

**One folder per task, across all your repos.** [Workstream](https://github.com/astrojose/workstream) gives each task its own folder, with every repo the task touches already on the task's branch. This extension lets you find, open, and manage those folders from Raycast.

## Get started

1. Install the Workstream CLI. If it's missing, the extension shows this command with a copy button.

   ```sh
   curl -fsSL https://workstream.astrojose.xyz/install.sh | sh
   ```

   Homebrew also works: `brew install --cask astrojose/tap/workstream`.

2. Run `workstream init` in Terminal.
3. Create your first workstream, either in Terminal with `workstream new checkout ~/code/web ~/code/api` or with **New Workstream** in Raycast.
4. Open **List Workstreams** and press Return to open it in your editor.

## Commands

| Command                        | What it does                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| **List Workstreams**           | Search your workstreams, open them in an editor or agent, and see each repo's status  |
| **New Workstream**             | Create a workstream from a template or start empty                                    |
| **Resume Last Workstream**     | Reopen the workstream you used last, in the same editor or agent. Assign it a hotkey. |
| **Workstream Monitor**         | Show your workstreams and any uncommitted changes in the menu bar                     |
| **Browse Repos and Templates** | See registered repos, templates, and workstream totals                                |

In Raycast 2.16 or later, add the **Resume Workstream** and **Workstream List** widgets from **Manage Widgets** in Root Search.

## Tips

- **Open in your editor.** Return opens the default editor from preferences. VS Code and Zed open every repo together in one window. **Open in…** also offers Vim, Ghostty, Finder, Terminal, and installed JetBrains IDEs.
- **Inspect a workstream.** Press `⌘I` in **List Workstreams** for branches, changes, and submodule state per repo. **Browse Repositories** shows the same for a single repo and opens it on its own.
- **Check pull requests.** Choose **Check PRs (gh)** to look up the current branches on GitHub. Install the [GitHub CLI](https://cli.github.com/) and run `gh auth login` to use this action.
- **Make a shortcut.** **Create Quicklink** on a workstream adds a Raycast shortcut that opens it.
- **Work with AI agents.** Open a workstream in Codex, Claude, or Antigravity (app or CLI) from the action panel. In AI Chat, `@`-mention **Workstream** to attach a workstream's repo status, or ask **Ask Workstream** about your workstreams.
- **Remove safely.** **Remove Workstream** asks first, and the CLI refuses to delete checkouts with uncommitted changes.

## Preferences

| Preference            | Use it to                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Default Editor**    | Choose what Return opens: VS Code, Zed, Vim, Ghostty, or Finder                                                                                        |
| **Agents and Owners** | Show who owns each workstream, claim and release actions, and the Mine and Agents filters. Turn it on when agents or teammates share your workstreams. |
| **Lease Owner**       | Set the owner the extension acts as, such as `human:alex`. Leave empty to use the CLI's `default_owner`.                                               |
| **Workstream Binary** | Point to the CLI if it isn't on `PATH`, in `~/.local/bin`, or in Go's binary folders                                                                   |
| **Workstream Config** | Use a config file other than the CLI default                                                                                                           |

## Script Commands

Optional Script Commands in [`scripts/`](scripts) add an `open-workstream.sh` command and a `workstream-status.sh` inline status that refreshes every minute. Add the folder in **Raycast Settings → Extensions → Script Commands → Add Directories**. Both honor `WORKSTREAM_BIN` and `WORKSTREAM_CONFIG`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
