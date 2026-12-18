# Agent Coding Guidelines

This is a Raycast extension project built with TypeScript and React.

## Build/Lint Commands

```bash
# Setup
npm install              # Install dependencies

# Development
npm run dev              # Start Raycast development mode
npm run build            # Build extension for production

# Code Quality
npm run lint             # Run ESLint checks
npm run fix-lint         # Auto-fix ESLint issues
npm run format           # Run Prettier formatting
npm run typecheck        # Run TypeScript type checking
npm test                 # Run Node test suite (*.test.ts via --experimental-strip-types)

# Publishing (official Raycast flow — run from this extension directory)
npm run build            # Validate for distribution first
npm run publish          # Open or update PR to raycast/extensions (npx @raycast/api@latest publish)

# If publish fails after remote/GitHub edits or store contributions:
npx @raycast/api@latest pull-contributions
npm run publish
```

### Publishing notes

- Prefer `npm run publish` from this repo. Do **not** hand-edit or force-push the Raycast monorepo fork for routine updates.
- First `publish` opens a PR on [`raycast/extensions`](https://github.com/raycast/extensions); later `publish` runs push more commits to the same PR.
- The CLI may squash commits. For full control, use the manual fork + PR flow described in [Publish an Extension](https://developers.raycast.com/basics/publish-an-extension).
- After someone else contributes or you edit the PR on GitHub, run `pull-contributions` before `publish` again.
- Local git remotes may be empty; publish still syncs via the Raycast CLI + GitHub auth.

## Tech Stack

- **Framework**: Raycast API + React
- **Language**: TypeScript (ES2023, strict mode)
- **Module**: ES modules
- **Runtime tests**: Node test runner with `--experimental-strip-types`
- **Linting**: ESLint with `@raycast/eslint-config`
- **Formatting**: Prettier (120 char width, double quotes)

## Code Style Guidelines

### Imports

- Use ES module syntax with `import`
- Specify the file extension for imports (e.g., `.ts`, `.tsx`)
- Order: React/Raycast imports first, then local modules
- Example: `import { List, Action, Icon } from "@raycast/api";`

### Formatting

- Line width: 120 characters
- Use double quotes for strings
- 2-space indentation
- Semicolons required
- Trailing commas in multi-line

### Types

- Enable `strict: true` in TypeScript
- Use explicit return types for functions
- Leverage Raycast API types
- Avoid `any` type

### Naming Conventions

- Components: PascalCase (e.g., `ModelUsage`)
- Functions: camelCase (e.g., `getUsageData`)
- Constants: UPPER_SNAKE_CASE or camelCase
- Files: camelCase or match component name
- Props interfaces: descriptive names

### Error Handling

- Use try-catch for async operations
- Show user-friendly errors via Raycast's `showToast` or `showHUD`
- Log errors for debugging
- Handle edge cases gracefully

### React Patterns

- Use functional components with hooks
- Prefer composition over inheritance
- Keep components focused and small
- Use `useState`, `useEffect`, `useCallback` appropriately
- Memoize expensive computations with `useMemo`

### Raycast Conventions

- Use Raycast API components: `List`, `Detail`, `Form`, `ActionPanel`
- Provide meaningful titles and subtitles
- Use appropriate icons from `@raycast/api`
- Implement keyboard shortcuts for common actions
- Use `ActionPanel` for user interactions

### File Organization

```
src/
  model-usage.tsx          # Main list-view command
  model-usage-menubar.tsx  # Menu bar command
  refresh-model-usage.ts   # No-view command: refreshes every agent, also on a schedule
  accounts/                # Multi-account state types (Claude, Codex)
  agents/
    types.ts               # Shared agent types (AgentDefinition, UsageState, AgentId)
    ui.tsx                 # Shared Detail/Accessory helpers for error/loading/empty
    format.ts              # Shared usage formatting helpers
    hooks.ts               # Shared cached-hook factories (TTL cache lives here)
    provider-hooks.ts      # All provider hook wirings (fetchers + auth + preferences)
    usage-cache.ts         # Pure cache-payload helpers, last-good rows, refresh outcomes (tested)
    refresh-summary.ts     # Toast/HUD wording after a manual refresh (tested)
    setup-actions.ts       # Sign-in command, key page and preference for agents not connected
    MetricsView.tsx        # Choose Metrics: which rows All models shows, and their order
    overview-metrics.ts    # Pure metric choices behind Choose Metrics (tested)
    usage-card.ts          # Pure SVG usage card (tested)
    usage-card-view.tsx    # Turns a renderer's Metadata rows into a card
    order.ts               # Agent order and Move Up / Move Down (tested)
    http.ts                # Shared HTTP helpers
    jwt.ts                 # Shared JWT helpers
    opencode-auth.ts       # Shared OpenCode credential helpers
    opencode-active.ts     # Shared OpenCode active-account helpers
  antigravity/             # Antigravity provider
  claude/                  # Claude provider
  codex/                   # Codex provider; accounts come from CODEX_HOME folders only
  copilot/                 # GitHub Copilot account and usage snapshots
  cursor/                  # Cursor provider
  devin/                   # Devin provider — CLI credentials.toml + GetUserStatus quota call
  muse/                    # Muse Code provider — auth.json/Keychain dca: token + muse-code/key
  ollama/                  # Ollama Cloud balance and local loaded models
  opencode-go/             # OpenCode Go provider
  openrouter/              # OpenRouter provider
  **/*.test.ts             # Node test-runner tests colocated with modules
assets/
  model-usage.png       # Extension icon
```

### Minimal Changes Principle

- When modifying code, minimize changes to other modules
- Prefer editing existing files over creating new ones
- Follow existing code patterns and conventions
- Keep PRs focused on single concerns

## Working with Raycast API

Key imports from `@raycast/api`:

- `List` - For searchable lists
- `Detail` - For markdown/text display
- `ActionPanel`, `Action` - For user actions
- `Icon` - For built-in icons
- `showToast`, `showHUD` - For notifications

Key imports from `@raycast/utils`:

- `useFetch`, `useSQL` - Data fetching hooks
- `runAppleScript`, `runShellCommand` - System integration
- `getPreferenceValues` - Access extension preferences

## Agent Architecture Notes

- The list-view registry lives in `src/model-usage.tsx` as `AGENT_REGISTRY`; keep it in sync with `ModelUsageById`, `AgentErrorById`, preferences in `package.json`, and menu-bar visibility when adding providers.
- The menu-bar command (`src/model-usage-menubar.tsx`) has separate provider wiring. Add providers there too when they should appear in the menu bar.
- Provider hooks should return a `UsageState<TUsage, TError>` shape for consistency.
- Each provider should keep its `fetcher`, `renderer`, and `types` responsibilities separate. Add `auth`, `parser`, or small utility modules only when the provider already needs that boundary.
- Multi-account providers (Claude, Codex) expose an account-aware hook (`useClaudeAccounts`, `useCodexAccounts`). Accounts are discovered from `CLAUDE_CONFIG_DIR` / `CODEX_HOME` folders (plus the Additional Homes preferences); there are no manually added accounts. Account state never carries tokens to the views.
- Reuse shared UI helpers from `src/agents/ui.tsx` for error/loading/empty states before adding custom UI. Providers whose usage is a few percentage windows (Muse Code, Devin, Ollama, GitHub Copilot) render through `src/agents/quota-windows.tsx`.
- The List detail pane is drawn by `src/agents/usage-card.ts` (pure SVG card) and `usage-card-view.tsx` (turns a provider's `List.Item.Detail.Metadata` rows into the card), so renderers keep emitting plain Label/Separator rows.
- `src/agents/MetricsView.tsx` (**Choose Metrics**, only on the All models row) picks which card rows All models shows and their order; choices are per provider, keyed by the original card label, stored in LocalStorage via the pure `src/agents/overview-metrics.ts`. Rows show `displayLabel()` wording so they match the cards. Each agent's own card always shows every row.
- Agents are reordered from the main list (Move Up / Move Down within the in-use or not-in-use group). Raycast has no disabled actions, so an impossible move is left out rather than shown.
- A rate limit or network error (`rate_limited`, `network_error`) keeps the last good numbers and marks them `heldBack`; views say when they're from. Other failures show as errors. Revalidate functions return a `RefreshOutcome` so manual refreshes can report what happened.
- Rows for agents that aren't connected (`not_configured`) get setup actions from `src/agents/setup-actions.ts` and **Check Again** instead of Refresh.
- Background checks run at most once per **Background Refresh Interval** (3 minutes minimum) per agent; interactive launches show the cache without fetching.
- The cache is unencrypted: never write tokens to it (see `stripAccountTokens`).
- `CHANGELOG.md` holds only the launch note; don't add per-change entries.
- Reuse shared formatting, HTTP, JWT, and OpenCode helpers from `src/agents` before adding provider-local duplicates.
- Provider `fetcher`/`auth`/`parser` modules must not import `@raycast/api` or `src/agents/hooks.ts` (directly or transitively) — the package has no runtime entry outside Raycast, so any such import breaks the Node test runner. Hook wiring, preference reads, and caching live in `src/agents/provider-hooks.ts` and `src/agents/hooks.ts` instead.
