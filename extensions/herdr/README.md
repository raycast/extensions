# Herdr for Raycast

Control [Herdr](https://herdr.dev/) workspaces and coding agents from Raycast.

![Herdr dashboard](metadata/01-dashboard.png)

<p>
  <img src="metadata/02-commands.png" alt="Herdr commands" width="49%">
  <img src="metadata/03-start-agent.png" alt="Start Agent" width="49%">
</p>

## Features

- Browse and control workspaces, tabs, panes, and agents.
- Start, prompt, inspect, rename, interrupt, and focus agents.
- Save reusable Start Agent configurations as Quicklinks.
- Create workspaces, tabs, splits, and Git worktrees.
- Select the session every command controls, attach it in a new window, or switch sessions in place.
- Target a saved SSH machine (such as `devbox`) with the same workspace, pane, and agent commands.
- Manage sessions, plugins, and agent integrations.
- Monitor agent status from the menu bar.
- Open the selected resource in your preferred terminal.

## Requirements

- macOS
- [Raycast](https://www.raycast.com/)
- [Herdr](https://herdr.dev/) 0.7 or newer

Install Herdr with Homebrew:

```bash
brew install herdr
```

The extension finds Herdr in `PATH`, `~/.local/bin`, `/opt/homebrew/bin`, and `/usr/local/bin`. You can also set an explicit binary path in its preferences.

## Saved machines and aggregation

Save each remote host in Herdr first:

```bash
herdr machine add devbox
```

Dashboard, Manage Agents, Manage Git Worktrees, Prompt Agent, and the menu bar now show **Local plus every enabled saved machine** together. Each row carries a machine tag, and actions route to the machine that owns that workspace, tab, pane, or agent. Unreachable machines are reported without hiding the others.

The **Saved Machine** preference still controls single-target commands such as Open Herdr. Leave it empty for Local, or set it to a saved label/ID such as `devbox`. Open Herdr then attaches to that profile's SSH target and remote session.

A saved profile owns one remote session, so session selection and session management stay Local. Integration installation, plugin installation, and local filesystem actions also stay Local. SSH authentication and host-key handling stay with Herdr and your normal SSH config. Saved-machine targeting requires a Herdr version with `herdr machine` support.

## Commands

| Command                       | Purpose                                        |
| ----------------------------- | ---------------------------------------------- |
| Dashboard                     | Browse and control the selected Herdr session  |
| Manage Agents                 | Control live coding agents                     |
| Prompt Agent                  | Send a prompt to an agent                      |
| Start Agent                   | Launch an agent or create a reusable Quicklink |
| Create Workspace              | Create a project workspace                     |
| Create Git Worktree           | Create a worktree-backed workspace             |
| Manage Sessions               | Select, attach, switch, and manage sessions    |
| Manage Git Worktrees          | Focus and manage Herdr worktrees               |
| Manage Plugins                | Install and control Herdr plugins              |
| Manage Agent Integrations     | Manage official detection integrations         |
| Agent Status in Menu Bar      | Monitor agents from the menu bar               |
| Open Herdr                    | Launch or attach to Herdr in your terminal     |
| Focus Agent Needing Attention | Jump to a blocked or completed agent           |

Pane navigation, splitting, zoom, and tab creation are available as disabled-by-default commands for custom global hotkeys.

Agent Status in Menu Bar refreshes in the background every minute once Background Refresh is enabled for it. It turns on the first time you open the command, and the toggle lives in Raycast Settings → Extensions → Herdr → Agent Status in Menu Bar.

Start Agent Quicklinks preserve the form configuration except environment variables.

## Sessions

Every command controls one session. Manage Sessions selects it: Select Session changes only what Raycast controls, while Attach in Terminal, Attach in New Window, and Switch to Session also open the session in your terminal. Until you select one, the Default Session preference decides.

Switch to Session detaches the selected session's clients in the terminal and attaches the new session in their place; the previous session keeps running. Detaching works in Terminal, iTerm2, and WezTerm, and only WezTerm can reuse the old client's window. The Attaching a Session preference chooses whether Enter attaches alongside or switches.

A stopped selected session is shown as stopped rather than replaced by another session. Attach to start it, or choose another session.

## Terminal support

Choose a terminal in the extension preferences. Terminal, iTerm2, Ghostty, and WezTerm can focus an existing Herdr client. iTerm2, Ghostty, and WezTerm open new clients in a tab when possible. Other terminals fall back to app activation or their native launch command.

Custom terminals can use an argument-safe launcher template with `{herdr}`, `{args}`, or `{command}` placeholders.

## Development

```bash
npm install
npm run dev
```

Run all checks with:

```bash
npm run check
```

## License

[MIT](LICENSE)
