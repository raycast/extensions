# HeyClaude Changelog

## [Native installs and discovery] - {PR_MERGE_DATE}

- Start with Search, Discover and Jobs on new installs. All prior shortcuts remain available in Raycast Settings.
- Scan shorter titles and previews, open the full role in Raycast and find sharing or contribution actions in submenus.
- Choose your preferred app and configure paths for MCP and skill installation.
- Review verified skill files before installing in Claude Code or Codex.
- Preview compatible Claude Code agents, commands and rules. Hooks and statuslines require a project and explicit approval of the script and local settings.
- Read and save resources offline, scroll through matching results and toggle compact mode with Command-D.
- Add HeyClaude Updates in Manage Widgets to see the latest MCP server, trending resources or recent updates.
- Search and favorite open roles beyond the first 100 results.
- Keep the last complete list if a later page fails to load.

## [Raycast 2 AI, Cross-Harness MCP Installer, and Safer Installs] - 2026-12-10

- Mention HeyClaude entries in Raycast AI Chat: choose HeyClaude in the
  composer's `@` menu, search the registry, and attach an entry's details,
  safety and privacy notes, and full asset to the message.
- Ask Raycast AI about the registry through HeyClaude's public, read-only MCP
  server (`https://heyclau.de/api/mcp`), with instructions to link each
  recommended entry and state its safety and privacy notes before an install.
- Install MCP servers in Claude Code, Codex, Cursor, or Antigravity, with a
  per-harness config view for each entry.
- Show an entry's safety and privacy notes before an MCP install, and restrict
  one-click installs of local stdio servers.
- Keep existing Claude Code and Codex servers available and direct updates to
  their respective apps. Serialize Cursor and Antigravity config updates and
  create a private backup before changing an existing file.
- Refuse MCP server and submission source URLs that carry credentials or use
  cleartext remote transport; accept `0.0.0.0` loopback URLs.
- Improve server-backed search with installable, source, platform, and trust
  filters, token-aware matching, and sectioned results.
- Show compact installability, source, trust, and safety/privacy badges with
  tooltips, and improve icon fallbacks for entries without brand icons.
- Add a Copy LLM Context URL action.
- Show install and config snippet actions from feed flags, fetching the detail
  payload when available and using the feed snippet when details are offline.
- Verify feed manifest hashes before trusting cached payloads.
- Add an optional Feed URL Override preference for preview and local testing.
- Use Raycast's common shortcuts: `Add Favorite` moves to the Pin shortcut
  (`⌘.`), `Copy Config` moves to `⌘⇧C`, and Open and Refresh follow the
  platform bindings.
- Update `@raycast/api` to 2.14.1 and `@raycast/utils` to 2.3.3.

## [Trending Resources, Recent Updates, and PR-first submissions] - 2026-06-07

- Add the `Trending Resources` command for registry entries with public
  activity signals.
- Add the `Recent Updates` command for recently added, updated, or removed
  HeyClaude entries.
- Use server-backed registry search for typed queries with paginated results.
- Refresh feed and detail caches from registry manifest signatures so stale
  detail payloads are invalidated when the feed changes.
- Load full copy text from HeyClaude LLM detail payloads when compact detail
  JSON omits the copy body.
- Route submit and suggest-change actions through HeyClaude's PR-first
  submission flow.
- Refresh Store screenshots, icon assets, and HeyClaude repository links.

## [Initial Store Release] - 2026-05-25

- Add the `Search HeyClaude` command.
- Browse the public HeyClaude directory by category.
- Copy or paste full Claude assets, install commands, and config snippets.
- Add structured detail metadata, share actions, Quicklink creation, and
  opt-in Snippet creation for install/config payloads.
- Save local favorites using Raycast LocalStorage.
- Rank frequently used entries and jobs locally with Raycast frecency sorting.
- Cache the public feed and per-entry details for resilient read-only search.
- Add dedicated `Submit New Content` and `Get Involved with HeyClaude`
  commands while keeping contribution paths browser/issue-first.
