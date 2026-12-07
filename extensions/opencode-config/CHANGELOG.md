# OpenCode Config Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Browse and edit global, CLI/TUI, system and project OpenCode configuration with forms
- Settings grouped into sections, with descriptions and allowed values from the OpenCode schema
- Show where each value comes from (global, project, `.opencode`) and when it is overridden
- Flag outdated (deprecated) and unknown configuration keys
- Migrate outdated V1 keys to OpenCode V2 with a diff preview; the result means exactly what OpenCode already read
- Config Doctor: find invalid settings, outdated keys, plain-text secrets and legacy folder names, with one-step fixes
- Move plain-text secrets to private files referenced with `{file:…}`
- Validate every change against the OpenCode schema before saving; keep comments and formatting
- Automatic backups with restore
- Projects you've used OpenCode in appear automatically; add more with a folder browser, by hand, or by scanning project folders
- MCP servers: add, edit, enable/disable, rename and duplicate local and remote servers
- Providers: add custom providers with a package picker, base URL, models and headers; keep API keys in an environment variable or a private file; log in with OpenCode from Terminal
- Agents and commands: edit config entries and markdown files side by side, customize or disable built-in agents, per-agent permissions
- Permissions and policies: ordered rule editor with inherited rules shown in the order OpenCode applies them
- Skills browser with "hide from model", per-skill permissions and a new-skill template; create or open AGENTS.md
- Theme picker for the terminal interface
- Default model picker in every config's settings, with models from `opencode models` and your providers
- Model, agent and theme suggestions in forms; any value can still be typed
- Config Doctor also checks markdown agents and commands for outdated or invalid frontmatter
- Config presets: built-in Safe Mode, Read-only Reviewer, YOLO, Local Models, Formatters + LSP On and Minimal / Reset, plus your own
- Switch Config Preset command: apply a preset to the global, TUI or a project config by merging, replacing the sections it touches, or replacing the whole file, always with a diff preview
- Save any config (or some of its sections) as a preset; secrets become `{env:…}` references and outdated keys can be converted to V2
- Edit, duplicate, delete, import (preset files or any opencode.json / cli.json) and export presets
- See which preset is active in each config file, and when the file was changed since it was applied
