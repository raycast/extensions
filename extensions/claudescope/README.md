# ClaudeScope for Raycast

The Raycast companion for [ClaudeScope](https://github.com/vladar107/claudescope),
a local transcript browser with a persistent multi-agent index. It is a client
for that app, not a standalone session parser: search the sessions ClaudeScope
has already indexed and open the exact matching message in its full threaded
view, straight from Raycast. It works with Claude Code, Codex, Copilot CLI,
Junie, pi, opencode, Antigravity, Grok, and FreeHand sessions.

## How ClaudeScope Differs

Search results open the exact matched message in the complete threaded
transcript, where ClaudeScope also exposes tool calls, file changes, subagents,
token usage, cost, and analytics. ClaudeScope Recent Sessions uses the same
normalized project and agent metadata across every supported source.

Unlike Claude Code-specific launchers and automation tools, ClaudeScope is
strictly read-only and works across multiple coding agents. It never resumes,
runs, modifies, or deletes agent sessions.

## Requirements

- macOS with Raycast
- ClaudeScope 0.17.0 or later (the first release with session deep links)

Install ClaudeScope using any supported channel, then run it once. The full
instructions are in ClaudeScope's
[Quick start](https://github.com/vladar107/claudescope#quick-start).

With npm (requires Node.js 22.13 or later):

```bash
npm install --global @vladar107/claudescope
claudescope
```

With Homebrew:

```bash
brew tap vladar107/tap
brew install claudescope
claudescope
```

With Nix:

```bash
nix profile install github:vladar107/claudescope
claudescope
```

The extension discovers `claudescope` through your login shell and common npm,
Homebrew, and Nix locations. If discovery does not match your setup, set the
absolute executable path in the extension preferences.

## Commands

- **Search ClaudeScope** — debounced full-text search with exact message links.
- **ClaudeScope Recent Sessions** — browse and locally filter the 75 most recent sessions.
- **ClaudeScope Live Agents** — watch sessions active in the last 15 minutes, grouped by
  whether they wait for you, refreshed every 5 seconds. Requires ClaudeScope 0.27.0 or later.
- **ClaudeScope Menu Bar** — live sessions as two numbers, waiting for you / working, refreshed
  every 30 seconds. The menu lists the sessions and opens them. The item is hidden while no
  session is live or ClaudeScope is stopped. Run the command once to turn it on.
  Requires ClaudeScope 0.27.0 or later.
- **Open ClaudeScope** — start the daemon if needed and open the local web app.

## Privacy

The extension invokes the installed `claudescope` CLI with bounded, read-only
JSON queries. It does not read agent transcript directories or ClaudeScope's
DuckDB index directly. It has no network client, account, API key, analytics, or
telemetry; transcript snippets stay on the Mac and are rendered only in Raycast.

## Development

```bash
npm install
npm run lint
npm run build
npm run dev
```

`npm run publish` is intentionally a separate maintainer step that opens a pull
request to the Raycast extensions repository.
