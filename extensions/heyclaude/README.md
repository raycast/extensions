# HeyClaude

Search [HeyClaude](https://heyclau.de) from Raycast and turn Claude agents, MCP servers, skills, hooks, rules, commands, guides, collections, statuslines, and AI jobs into usable actions.

Install the published extension from the [Raycast Store](https://www.raycast.com/jsonbored/heyclaude). This README describes the source in this repository. Extension updates reach the Store after Raycast review.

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

- **Search HeyClaude** searches every category. Use the filter to narrow results or show favorites. Open **Contribute** in the action panel to submit a resource or get involved.
- **Discover HeyClaude** opens Trending. Switch to Recent Updates from the filter menu.
- **Browse HeyClaude Jobs** shows open roles and employer application links.

Raycast keeps your existing command settings. In Raycast Settings → Extensions → HeyClaude, you can enable individual category shortcuts, Recent Updates, Submit New Content and Get Involved, or turn off any you rarely use.

## Raycast AI

- **Mentions**: in the AI Chat composer's `@` menu, choose HeyClaude and search the registry. A mentioned entry adds its details, trust, safety and privacy notes, and full asset to your message.
- **Ask HeyClaude**: the extension declares HeyClaude's public, read-only MCP server (`https://heyclau.de/api/mcp`), so Raycast AI can search, compare, and explain registry entries and install guidance. Its tools only read the public registry.

Raycast AI features need a Raycast plan that includes AI.

## Install from Raycast

Open **Search HeyClaude**, select a result and press **⌘ K**. Choose **Configure HeyClaude** to set a preferred app, CLI paths, MCP config files, skill folders or a Claude Code project. Press **⌘ D** to switch between previews and a compact list. Add **HeyClaude Updates** in **Manage Widgets** to see the newest MCP server and its listing date. Open the card to review the server in Raycast. You can also choose Trending or Recent Updates.

Browsing needs no account. Review each destination and confirm before installing.

- **MCP servers** use the Claude Code or Codex CLI, or update the selected Cursor or Antigravity JSON config. Existing nonempty config files are backed up. Some integrations need separate credentials or setup.
- **Skills** use verified HeyClaude packages. The extension checks SHA-256 and previews the Markdown files. The defaults are `~/.claude/skills` and `~/.agents/skills`. Existing skill folders are preserved.
- **Agents, commands and rules** install compatible instructions into the selected project's `.claude` directory or your personal `~/.claude` folder. Rules can load automatically. Agents inherit the parent’s tools.
- **Hooks and statuslines** require an existing project. Review the script and the proposed change to `.claude/settings.local.json`. Claude Code can run the script automatically with your permissions. Existing settings are backed up and existing statuslines are preserved.
- **Read Notes and Full Entry** previews an article and lets you save a Markdown copy. External packages and custom setups can require manual installation.

Configuration updates use a local sidecar lock. The extension never runs copied install commands. Contribution actions open the submission page for your review.

## Submission Safety

Raycast submission actions remain source-first. They help draft reviewed PR-first submissions with canonical source/docs URLs and do not upload, host, or publish community ZIP/MCPB artifacts. Maintainers review submissions before publication.

## Data and Privacy

The extension reads public HeyClaude data:

- [Registry feed](https://heyclau.de/data/raycast-index.json)
- Per-entry detail JSON under `https://heyclau.de/data/raycast/...`
- [Registry search API](https://heyclau.de/api/registry/search) for typed searches and AI Chat mentions
- [HeyClaude MCP server](https://heyclau.de/api/mcp), used only by Raycast AI when you ask HeyClaude
- [Jobs API](https://heyclau.de/api/jobs?limit=100)

Raycast `Cache` stores the latest successful registry feed, entry details, and jobs feed so the extension remains usable after a temporary network failure. Raycast `LocalStorage` stores your local favorites and local ranking signals. Installation paths and project settings stay on your Mac. Previews fetch public entry data and, for hosted skills, the package from HeyClaude.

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
