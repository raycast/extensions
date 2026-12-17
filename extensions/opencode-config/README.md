# OpenCode Config

Edit your [OpenCode](https://opencode.ai) configuration with forms instead of hand-written JSON: global settings, the terminal interface (TUI), and every project. Switch between config presets in one step, and see at a glance which settings are outdated.

![Settings of a project, with outdated settings flagged](media/outdated-settings.png)

## Commands

| Command                    | What it does                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| **Manage OpenCode Config** | Browse the global config, the CLI & TUI settings and your projects, then edit any setting. |
| **Open Project Config**    | Browse your folders like in Finder and open a project's config.                            |
| **Switch Config Preset**   | Apply a built-in or saved preset to any config file, with a preview of the changes.        |
| **OpenCode Config Doctor** | Find outdated keys, invalid settings and plain-text secrets, and fix them.                 |

## Features

- **Every setting, with forms.** Settings are grouped into sections (General, Providers & Models, MCP Servers, Agents, Commands, Permissions, Skills, Plugins, Formatters & LSP and more), with descriptions and allowed values taken from OpenCode's schema.
- **Dedicated editors** for providers and models, MCP servers, agents and commands (in the config or as markdown files), ordered permission rules, skills, themes and the default model.
- **Where values come from.** For each setting you can see whether it is set in the global config, the project, or `.opencode/`, and when it is overridden.
- **Outdated settings.** Keys that OpenCode V2 renamed or replaced are tagged **Outdated**. Migrate one or all of them with a diff preview; the result means the same as before.
- **Presets.** Use the built-in Safe Mode, Read-only Reviewer, YOLO, Local Models, Formatters + LSP On and Minimal / Reset presets, or save your own from any config. Apply a preset by merging it, replacing only the sections it touches, or replacing the whole file. Presets never store secrets: API keys become `{env:…}` references.
- **Projects found for you.** Folders you've used OpenCode in show up automatically. You can also add folders by hand, or scan folders such as `~/Projects`.

## Screenshots

|                                                                       |                                                                 |
| --------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Global config, CLI & TUI settings and projects](media/projects.png) | ![Picking the default model](media/default-model.png)           |
| **Manage OpenCode Config:** global config, TUI settings and projects  | **Default model**, with models from OpenCode and your providers |
| ![Built-in and saved presets](media/presets.png)                      | ![Config Doctor](media/config-doctor.png)                       |
| **Switch Config Preset:** built-in and saved presets                  | **Config Doctor:** checks every config file                     |

## Safe by design

- Every change is checked against OpenCode's schema before it is saved.
- Only the changed lines are rewritten: comments and formatting in your files are kept.
- A backup is saved before each write, and you can restore any backup from the extension.
- Secrets are entered in password fields. You can keep them in an environment variable or in a private file referenced with `{file:…}` instead of the config.
- The extension never writes OpenCode's credential store. To log in to a provider, it opens `opencode auth login` in Terminal.

## Requirements

- macOS.
- [OpenCode](https://opencode.ai/docs/) is optional but recommended: it supplies the list of available models and the provider login. If `opencode` isn't on your `PATH`, set its location in the extension preferences.

## Preferences

| Preference                         | Description                                                                                                                |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| OpenCode Binary                    | Path to the `opencode` executable, if it isn't on your `PATH`.                                                             |
| Project Roots                      | Comma-separated folders to scan for projects with OpenCode config, e.g. `~/Projects, ~/Developer`.                         |
| Scan Depth                         | How many folder levels below each project root to search.                                                                  |
| Show Folders I've Used OpenCode In | List the folders you've started OpenCode sessions in. The extension reads OpenCode's session history (read-only) for this. |

## Where config is read from

- Global: `~/.config/opencode/opencode.json` (or `$XDG_CONFIG_HOME/opencode`), and `cli.json` for the TUI.
- Projects: `opencode.json` / `opencode.jsonc` in the project folder and in `.opencode/`, plus the `agents/`, `commands/` and `skills/` folders.
- System: the managed config, shown read-only.

The OpenCode schema is downloaded from opencode.ai once a day; a bundled copy is used offline.
