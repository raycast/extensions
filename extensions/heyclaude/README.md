# HeyClaude

Search [HeyClaude](https://heyclau.de) from Raycast and turn Claude agents, MCP servers, skills, hooks, rules, commands, guides, collections, statuslines, and AI jobs into usable actions.

HeyClaude is a curated, GitHub-native registry for Claude and AI workflow content. The extension brings the registry into Raycast so you can find useful entries, inspect the details, copy the right asset, and open canonical sources without leaving your keyboard.

## What You Can Do

- Search the full HeyClaude registry or open focused commands for agents, MCP servers, tools, skills, rules, commands, hooks, guides, collections, and statuslines.
- Browse active AI, Claude, MCP, and agent jobs with external employer apply links.
- Inspect entries with structured metadata for category, brand, source, trust, platform support, verification, and canonical URLs.
- Copy full assets, install commands, config snippets, Markdown links, summaries, and brand domains.
- Paste full assets directly into the focused app when that is the workflow you want.
- Install MCP servers in Claude Code, Codex, Cursor, or Antigravity after reviewing the entry's safety and privacy notes and confirming the install.
- Mention HeyClaude entries in Raycast AI Chat, or ask Raycast AI about the registry through HeyClaude's public MCP server.
- Create Raycast Quicklinks for registry entries, category pages, jobs, feeds, and common HeyClaude pages.
- Create Raycast Snippets from install commands and config snippets when an entry includes them.
- Favorite useful entries and jobs, with local frecency sorting that keeps repeated workflows easier to reach.
- Submit new content or suggest changes through HeyClaude and PR-first review flows.
- Open project links for the website, registry, API docs, feeds, jobs, newsletter, and GitHub repository.

## Commands

- `Search HeyClaude`: unified search across the registry.
- `Search Agents`: Claude agent entries.
- `Search MCP Servers`: MCP servers and config-oriented entries.
- `Search Tools`: AI tools and supporting services.
- `Search Skills`: reusable Agent Skill packages and guidance.
- `Search Rules`: reusable AI coding rules.
- `Search Commands`: slash-command style assets.
- `Search Hooks`: Claude Code hook assets.
- `Search Guides`: practical guides and reference content.
- `Search Collections`: curated bundles and workflows.
- `Search Statuslines`: Claude Code statusline configurations.
- `Browse HeyClaude Jobs`: active AI, Claude, MCP, and agent roles.
- `Submit New Content`: guided contribution form that opens reviewed submission URLs.
- `Get Involved with HeyClaude`: newsletter, GitHub, contribution, jobs, API, feeds, and support links.

## Raycast AI

- **Mentions**: in the AI Chat composer's `@` menu, choose HeyClaude and search the registry. A mentioned entry adds its details, trust, safety and privacy notes, and full asset to your message.
- **Ask HeyClaude**: the extension declares HeyClaude's public, read-only MCP server (`https://heyclau.de/api/mcp`), so Raycast AI can search, compare, and explain registry entries and install guidance. Its tools only read the public registry.

Raycast AI features need a Raycast plan that includes AI.

## Read-Only by Default

The extension reads the public registry and writes nothing outside Raycast's own cache and storage unless you confirm an action.

It does not request accounts, OAuth, GitHub tokens, API keys, or local project-file access. The one local write is an MCP install you confirm: it runs the harness's own CLI (`claude mcp add-json`, `codex mcp add`) or adds the server to the harness's user config file (`~/.cursor/mcp.json`, Antigravity's `mcp_config.json`), backing up an existing file first. Contribution actions open browser URLs for reviewed HeyClaude submission flows. They do not create pull requests, forks, branches, or registry entries from Raycast.

The extension can create Raycast-native Quicklinks and Snippets only when you explicitly trigger those Raycast actions.

For config-file installs, HeyClaude uses an empty sidecar file to serialize writes. The lock is released if Raycast exits before the install completes.

## Submission Safety

Raycast submission actions remain source-first. They help draft reviewed PR-first submissions with canonical source/docs URLs and do not upload, host, or publish community ZIP/MCPB artifacts. Eligible submissions move through the same content validation, Superagent, and private maintainer-agent review used by website and GitHub submissions.

## Data and Privacy

The extension reads public HeyClaude data:

- [Registry feed](https://heyclau.de/data/raycast-index.json)
- Per-entry detail JSON under `https://heyclau.de/data/raycast/...`
- [Registry search API](https://heyclau.de/api/registry/search) for typed searches and AI Chat mentions
- [HeyClaude MCP server](https://heyclau.de/api/mcp), used only by Raycast AI when you ask HeyClaude
- [Jobs API](https://heyclau.de/api/jobs?limit=100)

Raycast `Cache` stores the latest successful registry feed, entry details, and jobs feed so the extension remains usable after a temporary network failure. Raycast `LocalStorage` stores your local favorites and local ranking signals. No analytics, accounts, tokens, or project-file data are used by the extension.

## Links

- Website: [heyclau.de](https://heyclau.de)
- Browse registry: [heyclau.de/browse](https://heyclau.de/browse)
- Submit content: [heyclau.de/submit](https://heyclau.de/submit)
- Jobs: [heyclau.de/jobs](https://heyclau.de/jobs)
- API docs: [heyclau.de/api-docs](https://heyclau.de/api-docs)
- GitHub: [JSONbored/awesome-claude](https://github.com/JSONbored/awesome-claude)

## Validation

This integration intentionally uses Raycast's npm-based tooling and keeps its
own `package-lock.json`. The root workspace remains pnpm-managed; do not remove
the Raycast npm island unless Raycast tooling is deliberately migrated and
validated separately.

```bash
npm run test:junit
npm run lint
npm run build
```
