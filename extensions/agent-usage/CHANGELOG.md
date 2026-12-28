# Agent Usage Changelog

## [Fix OpenCode 2.x login detection] - {PR_MERGE_DATE}

- Read logins from the database OpenCode 2.x stores them in, so Kimi, Synthetic, z.ai, MiniMax, DeepSeek, OpenRouter, and OpenCode Go keys are auto-detected again

## [Fix Claude "HTTP 429" caused by a stale Keychain login] - 2026-12-27

- Read the Claude Code Keychain item of the current macOS user first, so a leftover login stored under another account no longer hides the active one and fails with "HTTP 429"

## [Read Antigravity quota from `agy usage --json`] - 2026-12-24

- Use the official `agy usage --json` CLI command when the local Antigravity server cannot be probed (such as recent Antigravity Desktop builds that do not expose a CLI CSRF flag), restoring the Gemini Models weekly and 5-hour limits without requiring a running `agy` CLI server
- Preserve account email and plan metadata from the existing Google account fallback when available

## [Fix Kimi "No usage field in API response"] - 2026-12-23

- Read the Kimi monthly quota from the new `usages` response, so Kimi usage loads again (shown as a share out of 100, the only figure the API returns)

## [Fix Antigravity quota stuck at 100%] - 2026-12-23

- Show real Antigravity quota limits and reset countdowns when the agy CLI is running, with Google account quota information as a fallback
- Show the quota pools and **Weekly Limit Remaining** / **Five Hour Limit Remaining** rows reported by the API, with plain pool labels instead of long model lists
- Detect "no window open" placeholder responses (full quota whose reset re-anchors to five hours out on every fetch) and label those limits **Starts on first use** instead of showing a stuck countdown or a permanent 100%
- Fix weekly quota limits being incorrectly shown as 5-hour limits when their reset is near
- Base the accessory badge on the Gemini pool so a full Claude/GPT pool no longer pins it at 100%

## [Fix Claude "HTTP 429"] - 2026-12-21

- Identify the Claude usage request as Claude Code, which the Anthropic usage endpoint now requires, so Claude quotas load again instead of failing with "HTTP 429"

## [Add Vercel Token Pass usage] - 2026-12-21

- Track the Vercel Token Pass monthly allowance and 5-hour window in the list, menu bar, widget, and background refresh
- Add a **Vercel AI Gateway API Key** preference for a standard AI Gateway API key; only the Token Pass allowance is read and AI Gateway credits are ignored

## [Track multiple accounts in the Agent Usage widget] - 2026-12-14

- Pick the same provider and quota in multiple widget slots to show a different account in each slot. Use **Choose Widget Accounts** in the widget's action menu to pick specific accounts.

## [Add Agent Usage widget] - 2026-12-11

- Add an **Agent Usage** widget for Root Search: each agent's logo, tinted and inside a progress ring that fills and turns yellow and red as usage grows, with a percentage that says whether it shows what is left or used, and the agent name beside it
- Configure it from the widget's own settings: up to three slots, each an agent and the quota to track (tightest limit, 5-hour, weekly or monthly window, or provider-specific quotas such as Mistral API vs Vibe & Studio, Gemini Pro vs Flash, or Cursor Auto vs API), fill by usage or remaining quota, and optional reset times

## [Fix Antigravity "Port Error"] - 2026-12-11

- Find the Antigravity Desktop 2.37 local API port, which no longer answers the request Agent Usage used to detect it, so Antigravity quotas load again instead of showing "Port Error"

## [Show Mistral API quota in the accessory] - 2026-12-07

- Summarize the Mistral **API** allowance in the list accessory and menu bar instead of the Vibe & Studio block, which Raycast and CLI usage does not drain
- List the API allowance first in the Mistral details so the relevant quota is not buried under Vibe & Studio

## [Add Mistral subscription usage] - 2026-12-02

- Track monthly Vibe & Studio and API allowances and reset times, with a menu bar summary and background refresh
- Connect your account by pasting a Vibe CLI key into the **Mistral Vibe API Key** preference

## [Fix Cursor "not configured" for non-JWT access tokens] - 2026-11-06

### Bug Fixes

- Detect Cursor 3.27+ access tokens that are no longer JWTs and show a helpful message pointing to the Cookie header fallback, instead of a generic "not configured" error

## [Menu bar rate-limit submenus] - 2026-11-05

- Hover over Claude and Codex accounts to view 5-hour and 7-day quota bars, percentages, and reset countdowns
- Reuse Percentage Display for Remaining or Consumed (Used), keeping Remaining as the default
- Open each account's full details from its submenu; other agents retain their existing menu actions
- Hide rate-limit windows not reported by Codex or Claude; show an empty state when neither window is reported
- Handle Claude responses without a 5-hour window and fall back to weekly quota in account summaries
- Refresh provider usage when a quota row is clicked, show reset countdowns after ↻, and prevent overlapping manual refreshes
- Keep Open Details separate and provide a refresh retry action in error and empty states

## [Cursor sign-in on Windows] - 2026-10-16

- Auto-detect active Cursor authentication from the Windows state database, with `%APPDATA%\Cursor\auth.json` as a fallback

## [Add Raycast AI credits] - 2026-10-05

### New Features

- Show remaining Raycast AI credits, plan, and renewal date in the list and menu bar
- Add a **Raycast Session Cookie** preference for signing in with your raycast.com website session

## [Multiple Claude accounts] - 2026-09-19

### New Features

- Show every Claude account side by side instead of only the first one found. Claude now uses the same multi-account rendering as Codex and Copilot, in the list, the menu bar, and background refresh
- Add an **Additional Claude Homes** preference for extra `CLAUDE_CONFIG_DIR` directories (e.g. `~/.claude-personal, ~/.claude-work`), mirroring **Additional Codex Homes**. Accounts are labelled from their directory (`~/.claude-work` → "Claude • work")
- Name each row after the account it belongs to. A directory name carries the user's own meaning, so `~/.claude-work` stays "Claude • work"; the stock `~/.claude` names nothing, so it falls back to the signed-in account ("Claude • yourname") instead of an unattributable bare "Claude" row. The account email and organization are shown in the detail pane, the tooltip and the copied usage text

### Fixes

- Read each account's credentials from the macOS Keychain before its `.credentials.json`. Claude Code writes to the Keychain, so a credentials file left next to it can be days stale — Claude could report "Token Expired" while a valid token was already stored. Keychain services are resolved per config dir (the bare service for `~/.claude`, and a `sha256(<config dir>)` prefix for others), with the credentials file as fallback
- Refreshing a Keychain-backed token now writes back to the service it came from instead of the default one, so refreshing a secondary profile no longer overwrites the primary profile's entry
- Collapse accounts whose config directories resolve to the same place. `~/.claude` symlinked to a profile directory produced two Keychain entries with different tokens for one account, which token de-duplication alone could not catch

### Improvements

- An account whose token is missing the `user:profile` scope now shows that error on its own row instead of hiding the account
- Share the additional-home parsing between Claude and Codex, with test coverage it did not have before

## [Add Percentage Display preference] - 2026-09-14

### New Features

- Add a global **Percentage Display** preference (Remaining by default, or Used). In **Used** mode, quota percentages are shown as `100 − remaining` consistently across the main list, menu bar, tooltips, detail views, and copied usage text (e.g. 58% remaining → 42% used)
- Pie and progress bars flip direction in Used mode while warning colors stay based on quota remaining, so the visual meaning stays consistent

## [Fixed exhausted quota display] - 2026-09-10

- Keep MiniMax CN 5h and weekly usage visible with 0% remaining and reset countdowns when quotas are exhausted.
- Apply the same display to copied usage text.

## [Cached usage and background refresh] - 2026-09-09

### Improvements

- Add configurable background refresh every 1, 5, 15, 30, or 60 minutes, including when the menu bar is disabled
- Show cached provider and account rows immediately while checking credentials, then update the list when accounts or availability change
- Add the standard Refresh keyboard shortcut and avoid duplicate refresh requests for multi-account providers
- Keep cached usage for unchanged Amp and Grok credentials, and invalidate it on confirmed login changes
- Retain cached usage with an Account unverified label when credential checks fail or Antigravity's active account cannot be determined
- Keep manual and scheduled refresh independent of foreground credential checks

## [Fix Antigravity Closed-App Quota] - 2026-09-09

### Bug Fixes

- Fetch Antigravity quota via stored Google OAuth credentials when the Antigravity app/`agy` language server is not running, so Agent Usage still shows Gemini/Claude weekly and 5-hour limits
- Fill Antigravity email and plan on that OAuth path from Google userinfo and Cloud Code `loadCodeAssist`

## [Apply Saved Provider Order] - 2026-09-09

### Bug Fixes

- Apply the provider order from Move Up/Down in the list to the menu bar (use Refresh All after reordering)

## [Add OpenRouter credit balance] - 2026-09-08

### New Features

- Show the OpenRouter credit balance in the list and menu bar, auto-detected from an OpenCode `openrouter` login, `OPENROUTER_API_KEY`/`OPENROUTER_KEY`, or a pasted API key
- Read account credits from `/api/v1/credits` with a provisioning key, and fall back to the key's own spending cap from `/api/v1/key` for a regular inference key

## [OpenCode Go Zen usage API] - 2026-09-07

### Improvements

- Fetch OpenCode Go usage from the Zen JSON API (`https://opencode.ai/zen/go/v1/usage`) instead of scraping the workspace web page
- Replace the workspace ID and session cookie setup with an optional Zen API key, auto-detected from OpenCode (`~/.local/share/opencode/auth.json`)
- Show rolling, weekly, and monthly limits with per-window reset times in the detail view

## [Show Grok limit reset credits] - 2026-09-04

### New Features

- Show Grok manual usage-limit reset tokens in the detail view: remaining count and each expiration time, matching Codex

## [Copilot multi-account and AI credits] - 2026-08-29

### New Features

- Support unlimited named GitHub Copilot accounts, with separate rows in the main list and menu bar
- Add Copilot accounts through the existing **Manage Accounts** action
- Prefer the active GitHub CLI token from `gh auth token`, then fall back to `GITHUB_TOKEN` and `GH_TOKEN` as separate auto-detected accounts while retaining the legacy preference token

### Improvements

- Rename Copilot's Premium Interactions quota to AI Credits
- Show the remaining AI Credits as both a percentage and a credit balance, such as `24 / 300 credits`
- Support GitHub token discovery from Windows command shells as well as Unix login shells

## [Fix Amp usage parse] - 2026-08-27

### Bug Fixes

- Parse `amp usage` when labels are markdown-bold (`**Amp Free:**`), which is what the CLI emits when it is not attached to a TTY (Raycast's fetch path)
- Parse Amp Megawatt/Gigawatt subscription remaining (other usage + orb usage) in the detail view
- List and menu bar still show Amp Free when present; if Amp Free is absent they use the tighter subscription pool instead of 0%

## [Add AIHubMix Usage] - 2026-08-22

- Add AIHubMix balance monitoring to the main list and menu bar
- Query account remaining and used balances with an Access Key from https://console.aihubmix.com/setting, or `AIHUBMIX_ACCESS_KEY`

## [Add MinimaxCN support] - 2026-08-21

### New Features

- Add MinimaxCN (Chinese-region MiniMax) to the main list and menu bar
- Coding-plan quota window: 5h interval + weekly, with `current_interval_remaining_percent` fallback when counts are 0

## [Show Cursor Auto and API percentages] - 2026-08-16

### Improvements

- Show Auto and API remaining percentages together on the Cursor list and menu bar when both windows are available
- Color the Cursor usage pie from the tighter of the two windows

## [Add support for multiple CODEX_HOME] - 2026-08-15

- Support additional CODEX_HOME in preferences, letting users read from multiple active codex account

## [Add DeepSeek Usage] - 2026-08-14

- Add DeepSeek balance monitoring to the main list and menu bar
- Show total, topped-up, and granted balances
- Automatically detect API keys from OpenCode or environment variables, with manual setup available in Preferences

## [Fix Antigravity detection on 2.7+] - 2026-08-13

### Bug Fixes

- Detect the suffix-less `language_server` binary shipped by Antigravity 2.7+, which left the Antigravity row stuck on "Not Running" while the app was running

## [Fix ClinePass usage limits windows] - 2026-08-12

### Bug Fixes

- Restore the 5h Limit "Resets At" field, display the full usage limit window when no value have been returned (when the window haven't been consumed yet)

## [Add support for ClinePass] - 2026-08-10

### New Features

- Support the ClinePass subscription
  - Display the 5h (also in the progress pie), weekly and monthly limits
  - Also display your regular Cline credits if you have any
  - Allow to add multiple accounts just like Codex
  - Reads data from `~/.cline` (install the CLI or IDE extension & login) with support for manual User ID & API Key entry
- Show the Codex Display Name in the agents list in place of the email when possible (users might need to go on ChatGPT -> Profile to mint a new CloudFlare token as the endpoint is protected)
- Allow to reset manual Agents order
- Additional Codex rate-limits like 5.3-Codex-Spark now display

### Improvements

- Agents icons are now legible on dark mode (auto-generated dark variants couldn't be resolved on Windows so they're now bundled)
- Agents are now sorted by name by default (you might need to reset the order to benefit from it)
- Reduce the progressbar from 15 to 12 segments to avoid it being clipped on monitors with different resolutions/DPI/scale factors
- Display error messages in a Markdown box so they're not clipped

### Bug Fixes

- Usage pie charts now display again on Windows
- First-selected agent when you open the extension is the actual first of the list, not the first alphabetically

## [Support Claude Fable Usage Limits] - 2026-07-22

### Improvements

- Support Claude Fable and future model-scoped weekly usage limits from the Claude API structured `limits` array

## [Antigravity badge] - 2026-07-15

### Fixed

- The Antigravity list badge now derives from the first-party (Gemini) quota groups only, ignoring third-party (Claude/GPT) pools, so an account with a healthy Gemini quota reads green instead of collapsing to 0% when its separately-allocated third-party pool is exhausted. Third-party usage remains visible in the tooltip and detail panel

## [Codex quota badge] - 2026-07-15

### Fixed

- The Codex list badge now reflects the binding rate-limit constraint — the worst of the 5-hour, weekly, and code-review windows — instead of only the 5-hour window, so an account with an exhausted weekly limit reads red instead of a falsely-healthy green

## [Fix MiniMax no data display] - 2026-07-14

### Bug Fixes

- Fix MiniMax showing "—" (no data) for coding plan users: the upstream API now returns remaining percentages and per-window status instead of usage counts, so read `current_interval_remaining_percent` / `current_weekly_remaining_percent` when counts are 0, treat `status === 1` as an active plan window, and pick the active model first instead of matching by `MiniMax-M*` model name (new API uses `general` / `video`)

## [Fix Codex Plus plan parse error] - 2026-07-13

### Bug Fixes

- Fix Codex `parse_error` on Plus plan: tolerate `rate_limit.secondary_window: null` by detecting 5h vs weekly windows via `limit_window_seconds`, make `fiveHourLimit` / `weeklyLimit` optional, and skip the missing section in the detail view

## [Amp Free percent usage] - 2026-07-12

### Improvements

- Parse Amp Free as a percentage remaining (with optional reset note such as "resets daily") to match the current `amp` CLI output
- Show Amp Free as percent remaining in the list, detail, and menu bar; remove the amount/percentage display-mode preference

## [Add Grok Usage Provider] - 2026-07-12

### New Features

- Add Grok (xAI) provider to monitor SuperGrok / Grok Build credit usage in the main list and menu bar
- Auto-detect credentials from `~/.grok/auth.json` (or `$GROK_HOME/auth.json`) after `grok login`
- Refresh OIDC access tokens when expired, and retry billing requests after session refresh

### Improvements

- Auto-generate dark variants for monochrome provider SVG icons

## [Global TTL Cache] - 2026-07-15

### Improvements

- Implement a global disk cache with a configurable TTL (defaults to 3 minutes) to eliminate redundant API fetches and protect against rate limit errors when the menu bar runs in the background
- Only cache successful fetches — errors are retried on the next launch — and refetch immediately when the configured auth token changes
- Reduce boilerplate state-management code by consolidating every provider hook into two shared cached-hook factories
- Show when usage data was last fetched in the refresh actions of both commands

## [Antigravity CLI support] - 2026-07-02

### Improvements

- Detect the `agy` CLI and `antigravity-cli` installations as a fallback when the Antigravity app is not running
- Show detailed quota groups (from the `RetrieveUserQuotaSummary` endpoint) for both the app and CLI when the daemon supports it; the menubar reflects the lowest remaining percentage across all buckets, and falls back to the per-model view on older daemons
- Reorder model display priority to Gemini Pro → Gemini Flash → Claude for both the app and CLI

## [Add Cursor Usage Provider] - 2026-07-02

### New Features

- Add Cursor provider to monitor usage, spending, and rate-limit windows in the main list and menu bar
- Auto-detect Cursor app authentication, with optional cookie-header fallback in extension preferences

## [Improve Usage Display] - 2026-07-02

### Improvements

- Refresh provider icons and list rendering
- Show friendlier Codex plan names and all manual reset credit expiration times
- Improve Amp usage fetching and proxy request loading

## [z.ai weekly limits] - 2026-07-01

### Improvements

- Show z.ai weekly usage limits (tokens and time) alongside the existing daily limits

## [Codex OAuth multi-account support] - 2026-06-30

### Improvements

- Auto-detect multiple local Codex OAuth accounts from `CODEX_HOME` / `~/.codex`, using the format from https://github.com/loongphy/codex-auth

## [Improve Codex Usage Details] - 2026-06-29

- Show Codex manual limit reset credits and their next expiration time when available
- Support proxy environment variables for agent usage requests

## [Support Claude Config Directory] - 2026-06-16

- Respect `CLAUDE_CONFIG_DIR` when reading Claude credentials

## [Add OpenCode Go Provider] - 2026-05-15

- Add OpenCode Go plan usage display

## [Add MiniMax Provider] - 2026-04-30

### New Features

- Add MiniMax provider — monitor 5h interval and weekly coding plan quotas from MiniMax API
- Auto-detect MiniMax credentials from OpenCode (`minimax-coding-plan`) or `MINIMAX_API_KEY` environment variable
- Manual token support via extension preferences

## [Add Copilot Usage Provider] - 2026-04-14

- Add Copilot usage provider with GitHub Copilot internal API support
- Auto-detect Copilot token from `GH_TOKEN` / `GITHUB_TOKEN` with preference fallback
- Add Copilot visibility preference and list/menu bar entries

## [Add Windows Support] - 2026-04-12

- Add Windows support

## [Support Droid Encrypted Auth v2] - 2026-04-12

### Improvements

- Support Factory Droid's new encrypted auth v2 format with backward compatibility for legacy auth files

## [Synthetic Provider and OpenCode Integration] - 2026-04-09

### New Features

- **Multi-Account Support** — Add 2nd API key slot for Kimi and z.ai providers (fallback to secondary key if primary fails)
- Add Synthetic (synthetic.new) provider — monitor subscription quota, search hourly quota, and free tool calls
- Auto-detect Kimi, Synthetic, and z.ai credentials from OpenCode (`~/.local/share/opencode/auth.json`)
- **Named Multi-Account Support** — All API key providers (Codex, Kimi, Synthetic, z.ai) now support unlimited named accounts ("Work", "Personal", etc.) managed via a "Manage Accounts" screen accessible from the action panel (Cmd+M). Each account appears as its own row in the list.
- **Auto-detected accounts** — OpenCode, environment variable, and local auth file tokens now appear as separate "Auto-detected" accounts alongside manually added accounts
- **Quick API Key Copy** — Copy API key to clipboard with `⌘⇧C` from the provider list or Manage Accounts screen
- **OpenCode Active Indicator** — Shows a ⚡ bolt icon next to accounts whose API key is currently configured in OpenCode (auto-detected from `~/.local/share/opencode/auth.json`)

### Improvements

- **Kimi Accessory Normalization** — List view now shows `72%` instead of `72% remaining` to match other providers
- Move Antigravity provider below Gemini in default agent order
- Update Kimi API endpoint to new flat shape (`GET /coding/v1/usages`)
- Unify detail field names and progress bar style across all agents
- Extract shared utilities (`decodeJwtPayload`, `getRemainingPercent`, `formatDuration`, `cleanString`) to eliminate code duplication
- Deduplicate replenish-time calculation in Amp renderer
- Simplify token resolution in Kimi fetcher
- Document magic strings in Droid auth (WorkOS client ID, token refresh buffer)
- Name Claude OAuth beta header as constant with update instructions

### Bug Fixes

- **Critical:** Fix z.ai percentage calculation — API's `percentage` field is "percentage used" not "percentage remaining", so remaining = 100 - percentage
- **Critical:** Fix menubar to use multi-account hooks so all configured accounts are shown
- **Critical:** Fix menubar infinite re-render loop by memoizing `visibleAgents`
- Remove meaningless conditional in `handleRefresh` (both branches were identical)
- Hide antigravity model slots that have no data (prevents orphaned separators)
- Improve Amp parser not-logged-in detection with explicit signals
- Fix Amp revalidate race condition by using counter instead of boolean flag
- Remove conflicting `Cmd+C` keyboard shortcut from Copy API Key actions
- Remove dead `renderUnsupportedDetail` function
- Merge split kimi/fetcher import statements
- Fix z.ai preference label spacing

## [Settings Shortcut] - 2026-04-04

### Improvements

- Add a default keyboard shortcut for `Open … Settings` actions using Raycast’s `Keyboard.Shortcut.Common.Open`

## [Progress Bars & Zero-Config Auth] - 2026-03-16

### New Features

- Add ASCII progress bar visualization for all agent usage details
- Auto-detect Droid auth token from `~/.factory/auth.*` (zero config)
- Auto-detect Codex auth token from `~/.codex/auth.json` (zero config)
- Auto-detect z.ai API key from shell environment variables (`ZAI_API_KEY` / `GLM_API_KEY`)
- Auto-refresh usage data on menu bar click

### Improvements

- Unify detail field names and progress bar style across all agents
- Simplify Amp detail view (remove email and nickname)
- Simplify Gemini detail view (remove email and tier fields)
- Shorten Amp bonus duration format to "d" suffix

### Bug Fixes

- Fix z.ai env token lookup to be async and robust
- Harden Droid and Codex auth refresh and hook state

## [Add Claude Usage Provider] - 2026-03-09

- Add Claude usage provider powered by Claude CLI OAuth credentials
- Fetch Claude usage from Anthropic OAuth usage endpoint (5h, weekly, model-specific, extra usage)
- Add Claude visibility preference and provider entry in Agent Usage

## [Menu Bar is Coming and Fix some bugs] - 2026-02-24

### New Features

- Add agent usage menu bar command with quick overview
- Navigate to agent detail view on click from menu bar
- Add Configure Command action in menu bar
- Add progress pie icon to list item accessories

### Improvements

- Extract shared http, hooks, format, and UI utilities for better maintainability
- Skip hidden providers execution for better performance
- Rename z.ai label to z.ai(GLM) for clarity
- Update settings URLs for Codex and Droid

### Bug Fixes

- Fix z.ai showing remaining percentage instead of used percentage

## [Initial Version] - 2026-02-20

- Track usage for Amp, Codex, Droid, Gemini CLI, Kimi, Antigravity, and z.ai
- View remaining quotas and detailed usage breakdown
- Refresh data and copy usage details to clipboard
- Customize visible agents and display order
- Amp display mode: amount or percentage
