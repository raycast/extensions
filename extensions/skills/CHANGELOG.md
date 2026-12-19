# Skills Changelog

## [Store Cleanup] - {PR_MERGE_DATE}

- Remove development-only tests and the npm test script. Extension behavior is unchanged.

## [Widgets] - 2026-12-13

- Add a Popular Skills Root Search widget.

## [Handle Missing Skills With Null Path] - 2026-12-04

- Skip `skills list --json` entries with a null path (status `"missing"`) so Manage Skills loads instead of failing to parse the list


## [Inspect Agent Skills and Plugins] - 2026-11-01

- Add a read-only local package inspector for Agent Skills, Agent Plugins v1, and Claude Code/Codex compatibility layouts
- Validate skill metadata, plugin manifests, MCP server configuration, and package paths before showing components
- Group installed skills by management source and restrict removal to verified CLI installs
- Keep local-path source and dates visible as recorded, read-only lock-file details
- Add a Manage Plugins command for installed Claude Code and Codex plugins, with supported host CLI actions
- Verify Skills CLI ownership before offering removal and limit it to checked Codex and Claude Code installations
- Show available skill updates without automatically running the Skills CLI update command, which can affect other detected agents

## [Sync with Skills CLI 1.7] - 2026-10-22

- Show skills installed from a local path with a `~`-relative source in Manage Skills, instead of the absolute path offered as a repository link and URL
- Add the fx, Grok Build, Kimchi, MiniMax Code, Posit Assistant, Sarvam Code, and ZCode agents, so installing to Grok Build passes its real `grok` ID instead of failing
- Read `SKILL.md` frontmatter that starts with a byte order mark or has no content after it

## [Fix Multiline Skill Descriptions] - 2026-10-18

- Show complete descriptions from multiline YAML frontmatter in Search Skills and Manage Skills details
- Ignore invalid frontmatter metadata so skill details remain readable

## [Fix Skills List Troubleshooting] - 2026-10-17

- Include `--json` in the troubleshooting commands so they match the installed-skills list command used by the extension

## [Show Unexpected CLI Output When Listing Fails] - 2026-09-26

- Include what the `skills` CLI actually printed when "Manage Skills" cannot parse its installed-skills list, instead of only reporting that the output was unexpected

## [Fix Commands Waiting Forever Behind Each Other] - 2026-09-12

- Stop a second command from waiting indefinitely behind a running one: opening Manage Skills during "Update All Skills" now either gets its turn or reports that another skills command is still running, instead of showing an empty list and spinning for minutes
- Fail immediately on a permanent problem such as a support directory that cannot be written, which was previously retried forever
- Stop the running command when it loses its lock, rather than letting it keep changing the same skills another process is now free to change, and stop a failed lock release from replacing the real error
- Give read-only commands room for the initial download of the `skills` CLI, so an ordinary first run on a slow connection no longer fails
- Point a timed-out command at the custom package registry setup as well as the network, since a proxied registry is a common cause

## [Fix Update All Skills Timing Out] - 2026-09-11

- Allow `add`, `remove`, and `update` up to 5 minutes instead of 30 seconds, so "Update All Skills" no longer fails with a bare "Command failed: npx -y skills@latest update -g -y" once checking every installed skill's source takes longer than that
- Report that the `skills` CLI timed out, including whatever it printed before being stopped, instead of only the command that failed
- Include the CLI output in the logs copied by the failure toast's "Report Error" action, which previously carried only the original message
- Stop retrying a timed-out `bunx` run through `npx`, which only doubled the wait

## [Serialize Concurrent CLI Commands] - 2026-08-24

- Prevent simultaneous Raycast commands from racing in the shared `npx` cache and intermittently failing with `ENOTEMPTY`
- Read the installed-skill list and metadata from one locked snapshot so Manage Skills does not show mismatched data

## [Updated contributor] - 2026-08-18

## [Fix Runtime Detection and Skill Lookup] - 2026-07-30

- Detect `bun`/`node` installed outside a version manager or Homebrew, so "Unable to find a working bunx or npx command" no longer appears for Bun's official installer (`~/.bun/bin`), Nix / nix-darwin profiles, mise, and asdf
- Report what the `skills` CLI printed when it exits non-zero, instead of only "Command failed: bunx --silent skills@latest …" with no reason — the CLI writes its errors to stdout, which was being discarded
- Fall back to `npx` when `bunx` dies without printing anything at all, limited to read-only commands so a mutating `add`/`remove`/`update` is never run twice
- Resolve skills whose `SKILL.md` sits at the repository root (single-skill repos), which previously failed to load in the detail view
- Make the `read-skill` AI tool use the same repo-layout resolution as the detail view, so nested and root-level skills are readable

## [Document Custom Registry Configuration] - 2026-07-03

- Add README guidance for pointing `bunx`/`npx` at a custom package registry (corporate proxy) via `~/.npmrc` and `~/.bunfig.toml`, since Raycast does not inherit shell environment variables

## [Use Security Audit API] - 2026-06-26

- Use the Skills security audit API instead of parsing audit data from the skills.sh HTML page

## [Sync Skills Agent IDs] - 2026-06-26

- Sync the local Skills CLI agent ID fallback map with the upstream supported agents list

## [Add Update All Skills Command] - 2026-06-16

- Add a standalone "Update All Skills" command to update all installed skills directly from Raycast

## [Fix Skill Contents for Nested Skills] - 2026-06-09

- Fix skill details and the "Copy Skill Contents" action falling back to the repository README for skills nested under category folders (e.g. `skills/productivity/grill-me/SKILL.md`) by locating the real SKILL.md anywhere in the repository tree

## [Copy Skill Contents] - 2026-06-06

- Add a "Copy Skill Contents" action to copy a skill's full SKILL.md to the clipboard from search results, skill details, and installed skills, so it can be pasted into tools like ChatGPT or Claude without installing the skill
- Move the "Copy Install Command" action to `⌘ ⇧ I` so the canonical copy shortcut (`⌘ ⇧ C`) copies the skill contents

## [Fix Confirmation Dialog Icon] - 2026-06-05

- Show a relevant icon in the Update, Install, and Remove confirmation dialogs instead of falling back to the oversized extension icon on Windows

## [Fix Global Skill Updates] - 2026-06-04

- Run skill update actions against global installs, matching the global skill list shown in Manage Skills

## [Default Agents Preference] - 2026-06-01

- Add a "Default Agents" preference to pre-select agents when installing a skill, so frequently-used agents (e.g. Claude Code) are checked automatically without manual selection each time

## [Show Installed Skill Audit Details] - 2026-05-20

- Add an "Open on skills.sh" action and `skills.sh` detail link for published installed skills
- Show security audit statuses, audit links, and audit actions in installed skill details

## [Ask Skills AI Extension] - 2026-05-12

- Add `@skills` support in Raycast AI Chat with five tools: search the marketplace by query, read a skill's full instructions, list installed skills, install a skill for specific agents, and remove a skill

## [Fix Stale Search Results] - 2026-05-12

- Clear stale search results when the current search fails or is superseded by a newer query

## [Standardize Open Actions] - 2026-05-12

- Standardize **Open on skills.sh** and **Open Repository** actions across Search Skills and Manage Skills

## [Fix Support Directory Initialization] - 2026-05-11

- Ensure the extension support directory exists before cached hooks run, preventing "Could not create extension support directory" errors on first launch

## [Add Newly Supported Agents] - 2026-05-05

- Add 11 agents supported by the Skills CLI: AiderDesk, Code Studio, CodeArts Agent, Codemaker, Devin for Terminal, Dexto, ForgeCode, IBM Bob, Rovo Dev, Tabnine CLI, and Universal

## [Improve Installed Indicators, Source Matching & Refresh] - 2026-05-05

- Replace the green "Installed" tag in "Search Skills" with a green check-circle indicator and green skill icon for installed skills
- Show the skill source (`owner/repo`) as the subtitle in "Search Skills" and "Manage Skills" to better distinguish skills between them
- Move "Search Skills" result details out of the side panel and into a full-screen detail view
- Detect skills with the same `skillId` installed from different sources. Show a warning indicator and rename the "Install Skill" action to "Replace Installed Skill" for clarity on the outcome
- Immediately refresh installed indicators in "Search Skills" after installing or replacing a skill
- Add "Refresh Installed Skills" actions with Cmd+R in "Manage Skills"
- Consolidate shared install, remove, and update action handling for more consistent confirmations, toasts, and error messages

## [Show Last Updated Date in Search Results] - 2026-04-30

- Show the repository's last updated date in the skill detail panel, displayed as a relative time (e.g. "3 days ago")

## [Add Repository Shortcut] - 2026-04-30

- Add a keyboard shortcut to open a skill's repository from the action panel

## [Fix Windows bunx Fallback] - 2026-04-30

- Fix the Skills CLI throwing `'"bunx"' is not recognized as an internal or external command` on Windows when Bun is not installed; the extension now correctly falls back to `npx` as intended

## [Add bunx support] - 2026-04-28

- Added initial support for `bunx`, it is only called optimally if `npx` is not found

## [Add Skills CLI Telemetry Opt-Out] - 2026-04-28

- Add an extension preference to opt out of anonymous usage telemetry collected by the underlying Skills CLI when commands are run from Raycast
- Pass `DISABLE_TELEMETRY=1` to all Skills CLI invocations when the preference is enabled
- Trim the optional GitHub token preference before using it for repository stats and update checks

## [Fix Homebrew `node@` Resolution and add Custom `npx` Validation] - 2026-04-23

- Detect versioned Homebrew Node formula bins like `/opt/homebrew/opt/node@24/bin` so the Skills CLI can find `node` when `npx` comes from Homebrew, while still preferring Node installs from version managers first
- Validate the optional "Custom npx Path" override before running the CLI and show a clearer error detail when the configured path is incorrect

## [Fix Silent Auto-Update on Load] - 2026-04-21

- Stop silently auto-updating outdated skills when opening Manage Skills
- Fix the orange "Update available" highlight that stopped appearing for outdated skills

## [Show Installed Badge in Search Results] - 2026-04-20

- Show a green "Installed" tag on search results for skills that are already installed locally

## [Update Individual Skills] - 2026-04-17

- Add per-skill update action using `skills update <name>` (requires `skills` CLI 1.5.0+), so a single outdated skill can be updated without touching the others

## [Reduce Complexity] - 2026-04-11

- Remove test infrastructure (vitest, test stubs, all test files) that added maintenance burden without meaningful coverage
- Inline over-abstracted `CommandStates` components back into command files
- Restore internal functions to private scope

## [Follow Up on Maintainability] - 2026-04-03

- Add hook-level tests for `useSkillContent` and expand `skills-cli` coverage around CLI error normalization and agent id mapping
- Standardize `search` and `manage` empty/error states with shared retry handling and clearer recovery copy
- Document the maintainer validation workflow in `README.md` and add a manual smoke checklist in `TESTING.md`

## [Improve Maintainability] - 2026-04-02

- Add `vitest`-based unit tests and an opt-in live API test for the `skills` extension
- Extract search and skill content loading logic into reusable helpers for easier testing and maintenance
- Improve empty states in the search and manage flows while keeping the current upstream behavior intact

## [Remove Trending Skills Command] - 2026-03-31

- Remove the "Trending Skills" command — the skills.sh API has no trending endpoint, so the command was using a search query hack (`?q=skill`) that only returned skills with "skill" in the name, missing the majority of popular skills

## [Agent-Specific Skill Installation] - 2026-03-31

- Support installing skills to specific agents instead of all agents at once
- Show all 43 supported agents with already-installed agents marked as read-only

## [Fix `fnm` macOS Path Resolution] - 2026-03-28

- Detect additional macOS `fnm` install locations, including `~/Library/Application Support/fnm`
- Match the official `fnm` directory resolution preference order when resolving `fnm` paths.

## [Agent-Specific Skill Removal] - 2026-03-27

- Support removing skills from specific agents instead of all agents at once
- Show an agent picker form with checkboxes when a skill is installed in multiple agents

## [Lock File Metadata] - 2026-03-23

- Show skill source, install date, and update date from the global lock file in the detail panel
- Add "Open on GitHub" action for installed skills
- Add "Copy Source URL" action for installed skills

## [Improve macOS `npx` Path Resolution] - 2026-03-20

- Run the Skills CLI without spawning a login shell by building an explicit PATH for Homebrew and common Node.js version-manager installs
- Add a custom `npx` path preference for non-standard setups
- Show clearer recovery guidance for `npx` and Skills CLI failures, including a shortcut to open Extension Preference

## [Fix Incomplete Agent List] - 2026-03-17

- Use `skills list --json` for structured output instead of parsing ANSI text
- Show all supported agents in the filter dropdown and detail panel

## [Highlight Outdated Skills] - 2026-03-16

- Highlight outdated skills with an orange hammer icon in the installed skills list
- Show "Updates Available" section with count when updates exist

## [Fix Duplicate Audit Error Toast] - 2026-03-11

- Fix error toast showing twice when re-selecting a skill with a failed audit fetch

## [Security Audits Data] - 2026-03-11

- Parse security audit data from skills.sh and show their status in the skill's details
- Warn before installing skills with failed security audits
- Added actions to open the security audit links

## [Fix allowed-tools TypeError] - 2026-03-09

- Fix crash when SKILL.md contains single-value allowed-tools (e.g., `allowed-tools: Bash`)
- Normalize allowed-tools to array before rendering

## [Rich Skill Metadata] - 2026-03-07

- Display description, license, compatibility, and allowed tools from SKILL.md frontmatter in the detail panel
- Show GitHub star count alongside install count
- Show skill description as list item subtitle when the detail panel is hidden

## [Update Skills] - 2026-03-01

- Check for available skill updates on launch
- Show "Update available" badge on skills with updates
- "Updates Available" summary section with update count
- "Update All Skills" action (Cmd+Shift+U)

## [Inline Detail Panel] - 2026-02-26

- Replace push-to-detail views with inline detail panels across all commands
- Toggle detail panel visibility with Cmd+D
- Lazy-load skill content only for the selected item

## [Install & Remove Skills] - 2026-02-17

- Install skills directly from search and trending commands
- New "Manage Skills" command to view and remove installed skills
- Agent filter dropdown to browse skills by agent

## [Fix Skill Details] - 2026-02-11

- Load SKILL.md files first, fallback to README.md
- Add automatic caching with useCachedPromise
- Improve loading performance with parallel fetch requests
- Fix screen flickering when loading skill details

## [Fix Screenshots] - 2026-02-11

- Move screenshots to assets folder and update README references

## [Initial Version] - 2026-02-11

- Search skills with real-time debounced search
- Trending skills ranked by total installs
- Filter skills by owner/organization
- View skill details
- Copy install commands to clipboard
- Open skill repository on GitHub
- Open skill page on skills.sh
