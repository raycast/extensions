# Workstream - Agent Workspaces

**Your prepared work, ready to pick up.** [Workstream](https://github.com/astrojose/workstream) keeps each piece of work's repositories, brief, plan, and handoff context together in a dedicated workspace. Prepare several tasks across projects, then open one in your editor or AI agent when you're ready to continue.

This extension helps you find, open, inspect, and resume those workstreams from Raycast. The separately installed Workstream CLI manages the repository checkouts and leases; the [agent plugin](https://github.com/astrojose/workstream#agent-plugin) guides preparation and handoffs.

## Prepare now, pick up later

1. Discuss a problem and the relevant repository links with an agent before implementation.
2. Have that agent prepare a workstream with the necessary checkouts, root `AGENTS.md`, and a `PLAN.md` or `HANDOFF.md` capturing the agreed scope, decisions, open questions, and next steps. Release the preparation lease when handing it over.
3. Use **List Workstreams** to find the work when you're ready. Open the whole workstream in a fresh agent session so it can read the root context, claim ownership, and implement within the agreed scope.
4. Update the handoff and release ownership before another session continues. **Resume Last Workstream** reopens the last workspace in the same editor or agent.

You can prepare future work as well as active tasks. Different workstreams can touch the same repositories through separate Git worktrees. You and your agents maintain the root plans and handoff notes. Raycast opens the workspace and shows local ownership and Git activity.

## Get started

1. Install the required Workstream CLI separately. The extension shows the install command with a copy button if the CLI is missing.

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

![Workstream List with demo tasks and Resume Workstream with a recently opened task in Root Search](media/root-search-widgets.jpg)

## Tips

- **Open in your editor.** Return opens the default editor from preferences. VS Code and Zed open every repo together in one window. **Open in…** also offers Vim, Ghostty, Finder, Terminal, and installed JetBrains IDEs.
- **Inspect a workstream.** Press `⌘I` in **List Workstreams** for branches, changes, and submodule state per repo. **Browse Repositories** shows the same for a single repo and opens it on its own.
- **Check pull requests.** Choose **Check PRs (gh)** to look up the current branches on GitHub. Install the [GitHub CLI](https://cli.github.com/) and run `gh auth login` to use this action.
- **Make a shortcut.** **Create Quicklink** on a workstream adds a Raycast shortcut that opens it.
- **Work with AI agents.** Open the whole workstream in Codex, Claude, or Antigravity (app or CLI) from the action panel so the session starts at its root context. In AI Chat, `@`-mention **Workstream - Agent Workspaces** to attach a workstream's repo status, or ask **Ask Workstream - Agent Workspaces** about your workstreams.
- **Remove safely.** **Remove Workstream** asks first, and the CLI refuses to delete checkouts with uncommitted changes.

## Preferences

| Preference            | Use it to                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Default Editor**    | Choose what Return opens: VS Code, Zed, Vim, Ghostty, or Finder                                                                                        |
| **Agents and Owners** | Show who owns each workstream, claim and release actions, and owner filters. Turn it on when agents or teammates share your workstreams.               |
| **Lease Owner**       | Set an owner such as `human:alex` to enable **Mine**. Leave empty to use the CLI's `default_owner` for claim and release actions.                       |
| **Workstream Binary** | Point to the CLI if it isn't on `PATH`, in `~/.local/bin`, or in Go's binary folders                                                                   |
| **Workstream Config** | Use a config file other than the CLI default                                                                                                           |
