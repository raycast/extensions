# Paneru for Raycast

Control [Paneru](https://github.com/karinushka/paneru) windows, virtual workspaces, and native macOS Desktops from Raycast. Search the full control catalog, assign Raycast hotkeys, inspect existing Paneru bindings, and edit TOML settings without leaving Raycast.

> **macOS only.** Paneru must be installed and running, and macOS Accessibility permission must be granted to Paneru.

## Features

- Searchable commands for window focus, movement, swapping, sizing, stacking, displays, floating layers, and Paneru workspaces.
- Native macOS Desktop commands for focus, movement, creation, destruction, reordering, swapping, pinning, and application assignment.
- **View Paneru Keybindings** to inspect existing TOML assignments without changing them.
- **Configure Paneru** to edit individual TOML settings and named window rules while preserving unrelated text and comments.
- **Migrate Paneru Keybindings** to prepare an AI-assisted migration plan with explicit readback and conflict checks.

Use a positive number for workspace, Desktop, or display targets. Run `paneru query active` to find display IDs. Numbered workspace actions are available in **Control Paneru**, but cannot be migrated to individual Raycast hotkeys.

## Install and configure

**Version compatibility:** Some commands, such as **Overview**, are available on [Paneru’s main branch on GitHub](https://github.com/karinushka/paneru/tree/main) but may not yet be included in packaged releases. If Raycast lists a command that your installed version of Paneru doesn’t recognize, check for a package update or build Paneru from source.

1. Install [Paneru](https://github.com/karinushka/paneru) with Homebrew or Cargo, start it, and grant the required macOS Accessibility permission.
2. Open **Control Paneru** in Raycast and search for a window action, such as **Window Center**.
4. If automatic discovery does not find Paneru, set **Paneru Binary Path** to its absolute executable path.
5. If the active TOML file is not discovered, set **Paneru Configuration Path** to its absolute path.
6. Assign hotkeys in Raycast Settings → Extensions → Paneru.

Homebrew (Apple Silicon and Intel) and `~/.cargo/bin/paneru` are detected automatically. Runtime commands do not modify configuration. **Configure Paneru** writes only when you save a setting.

## Controls

The catalog follows the upstream [Configuration Guide](https://github.com/karinushka/paneru/blob/main/CONFIGURATION.md#5-keybindings), including documented aliases. Virtual Workspaces and native macOS Desktops are separate sections in **Control Paneru**.

The list shows exact Paneru binding names alongside titles using the reference terminology. Targeted commands accept a positive workspace/Desktop number or display ID, both in root search and in a form in the control list.

## Configuration and migration

### AI-assisted keybinding migration

Open **Migrate Paneru Keybindings** or use the action from **View Paneru Keybindings**:

1. Copy the generated prompt into Raycast AI Chat and mention `@raycast-settings`.
2. Import the returned JSON report and review every assignment.
3. Confirm the final settings readback before disabling any Paneru bindings.
4. Test the shortcuts. **Restore Paneru Bindings** can restore the original file when it has not changed since export.

The extension cannot authenticate pasted AI evidence or independently prove Raycast global-hotkey state. Manual review is required. Exporting and importing a report never changes Paneru bindings.

### Configuration safety

The editor discovers `PANERU_CONFIG`, `~/.paneru`, `~/.paneru.toml`, then the XDG configuration path. Detected Lua configurations block TOML editing. Saves preserve unrelated text and comments, create a neighboring backup, check for external edits, and write the resolved symlink target in place. A saved file does not prove daemon acceptance, so verify live behavior after saving.

## Why the CLI rather than Lua?

Raycast runs TypeScript in Node. Paneru's external Lua interface requires a Lua interpreter and separately compiled `paneru.so`; it is not installed by `cargo install paneru`. Its embedded Lua runtime is designed for configuration and callbacks, with no documented CLI Lua-evaluation endpoint.

This extension uses `paneru send-cmd` with separate arguments and no shell. It reaches the same command system used by Lua's `paneru.run`. Existing Lua configurations continue to work.

References: [Lua API](https://github.com/karinushka/paneru/blob/main/SCRIPTING.md) and [command parser](https://github.com/karinushka/paneru/blob/main/src/types/argv.rs).
