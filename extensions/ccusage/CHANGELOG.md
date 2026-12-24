# Claude Usage (ccusage) Changelog

## [Fix Usage Limits for credit-billed accounts and Windows] - {PR_MERGE_DATE}

### Added

- Usage Limits now shows the monthly usage-credit spend (for example "$346 of $1,500.00") for Enterprise and other credit-billed accounts that have no 5-hour or 7-day window, in the Usage Limits section, the widget, the menu bar and the AI tool. Accounts with windows are unchanged.
- The Usage Limits widget shows the amount spent inside its ring and uses the Claude logo as its icon.
- The Usage Limits (Compact) widget shows a credit-billed account's spend as a single `Usage Credits` line.

### Fixed

- The Claude Usage command now runs ccusage on Windows. `npx` is a `.cmd` shim there, so launching it without a shell failed with `spawn npx ENOENT`.
- The search path passed to ccusage now uses the platform's separator instead of always using a colon.
- On Windows, ccusage is now started through `cmd.exe` with a validated, quoted command line instead of Node's `shell` option. A custom npx path that contains characters `cmd.exe` would interpret (`"`, `%`, `!`) is rejected with a clear message.
- A usage-credits row with an out-of-range `decimal_places` no longer fails to render, and one with no reported spend no longer shows `$0.00`.
- The remaining percentage in the Usage Limits list, widget and menu bar stops at 0% when spend passes the monthly cap, instead of going negative.

### Changed

- The extension now lists Windows as a supported platform.

## [Add Usage Limits (Compact) widget] - 2026-12-21

### Added

- Usage Limits (Compact) widget that lists each limit as one line with a pie, the time until reset, and the percent, so even the smallest card shows the 5-hour and 7-day limits together. It follows the Usage Display Mode preference and uses the same yellow and red as the Usage Limits widget. A Click Action setting picks what clicking a row opens: the Claude Usage command (the default), your usage page in the Claude app or on Claude.ai, the Claude app, or a refresh of the limits. While extra usage is turned on, its spend against the monthly limit takes the title row's place as the last line.

## [Add Usage Limits widget] - 2026-12-11

### Added

- Usage Limits widget that shows the 5-hour, 7-day, and per-model limits as gauges, with the time until each resets. It follows the Usage Display Mode preference and turns yellow at 70% and red at 90% used.

## [Add Token Usage widget] - 2026-12-11

### Added

- Token Usage widget that charts Claude Code total tokens, cost, input, output, and cache tokens over a chosen period (7, 14, 30, or 90 days, default 7), with each chart's total for the period

### Changed

- Token counts show billions and trillions as `B` and `T`
- Updated to `@raycast/api` 2.16

## [Fix Today's Usage showing an earlier day] - 2026-12-03

### Fixed

- Today's Usage no longer shows the last day you used Claude Code as today when there is no usage yet today ([#25159](https://github.com/raycast/extensions/issues/25159))

## [Support plans without a 5-hour limit] - 2026-11-04

### Fixed

- Usage limits load again on plans that no longer have a 5-hour limit. The 5-hour rows are hidden, and the menu bar title, pie icon, time remaining, and `{usageLimit}` placeholder fall back to the 7-day limit.
- A limit window or `limits` entry that is missing or in an unexpected format no longer blocks the others from showing.
- When no limit window can be read, the error shows the actual problem and the response's structure (keys and types only) instead of always suggesting `claude login`.

## [Fix loading and add section preferences] - 2026-10-18

### Fixed

- Share summary and session requests across views to avoid duplicate scans and timeouts on large histories.
- Cache compact session results while preserving model totals from the full history. Reuse fresh reports across launches and keep cached data visible when a refresh fails.
- Show completed summaries while session details are still loading, and distinguish loading from empty results.

### Added

- Main-command preferences to show or hide each section. Reports and refresh timers run only when a visible section needs them.
- A This Month section after This Week, with monthly totals and comparisons.

## [Fix npx failure with missing npm prefix and surface CLI errors] - 2026-09-07

### Fixed

- Only set `npm_config_prefix` to `~/.npm-global` when that directory exists — pointing npm at a missing prefix made npx fail with ENOENT on nvm/Homebrew installs, breaking every command
- Report the actual failure reason (spawn error, exit code, signal, or timeout, with stderr) when the ccusage CLI fails, instead of a misleading "No output received"

## [Fable support and per-model limits] - 2026-08-29

### Added

- **Frontier model tier:** Model Statistics now groups Fable into a Frontier tier above Premium, so its higher per-token pricing stays separate from Opus. Tiers also render in a fixed order rather than in whatever order the models arrive.
- **Per-model limits everywhere:** The Usage Limits detail view and the `get-usage-limits` AI tool now show per-model windows alongside the 5-hour and 7-day totals. Previously these appeared only in the menu bar.

### Changed

- Per-model limits are read from the usage endpoint's self-describing `limits` array, so a window for any model shows up under its own name and period without an extension update. The older `seven_day_sonnet` and `seven_day_opus` fields still supply any window the array does not carry.
- The menu bar and Usage Limits view render every limit window through one path instead of hardcoding a block per window, so the 5-hour, 7-day, and per-model rows stay consistent with each other.

## [Rename to Claude Usage] - 2026-07-29

### Changed

- Renamed the extension from "Claude Code Usage" to "Claude Usage" — the Usage Limits and menu bar tracking reflect your overall Claude plan, not just Claude Code
- Documented the Pie Chart menu bar icon style in the README

## [Add menu bar section visibility toggles] - 2026-07-29

### Added

- **Section visibility toggles:** Individually show or hide each menu bar dropdown section — Rate Limits, Today's Usage, This Week, Monthly Usage, Total Usage, Current Block, and Working Time. All default to visible, so existing menus are unchanged.

## [Add pie chart icon, pies progress style, and time remaining display] - 2026-07-28

### Added

- **Menu Bar Icon Style:** 'Pie Chart' — SVG pie icon showing 5-hour utilization, filling clockwise with Claude's orange
- **Progress Bar Style:** 'Pies' — per-row pie SVG icons on rate limit rows instead of Icon.Gauge
- **Time Remaining Display:** Show Time Remaining toggle appends 5-hour session countdown to the menu bar title text
- **Time Remaining Format:** Customizable template string with placeholders: `{h}h{m}m`, `{M}m`, `{h.f}h`, etc.

## [More progress bar styles] - 2026-07-12

### Added

- Six new progress bar styles — "Dots" (`●○`), "Segmented" (`▮▯`), "Squares" (`■□`), "Diamonds" (`◆◇`), "Stars" (`★☆`), and "Braille" (`⣿⣀`) — shape-based tracks that render consistently whether a menu row is idle or selected, unlike the Solid style's shade track; the default is unchanged

## [Keep rate-limit bars visible during backoff] - 2026-07-12

### Fixed

- Rate limit progress bars no longer disappear when the menu bar restarts during a rate-limit backoff window. Restored cached limits now mark the feature available immediately, instead of waiting for a fetch that the backoff guard skips

## [Reconcile menu bar usage readouts] - 2026-07-10

### Fixed

- Rate-limit percentages now agree across surfaces. The menu bar title, the progress bars, and the command's Usage Limits accessory all follow one "Usage Display Mode" preference, which defaults to Consumed so they match Claude's own settings out of the box
- The last-fetched time now persists across relaunches, so a fresh menu bar process reports the real age of its data in "Last Updated" and the stale-data warning instead of a blank timestamp

### Changed

- The former menu bar "Progress Bar Mode" preference is now an extension-level "Usage Display Mode" preference and defaults to Consumed. If you previously set it to Remaining, reselect it in the extension preferences

## [Honor server rate-limit backoff] - 2026-06-10

### Fixed

- Usage Limits no longer freeze after the Claude API returns a rate-limit response. The fetch now honors the server's `retry-after` window, coordinates one backoff across the menu bar and main view, and shows the real wait time
- An expired token in `~/.claude/.credentials.json` no longer shadows a fresh Keychain token

## [Tolerate dateless sessions] - 2026-06-03

### Fixed

- Session views no longer crash when `ccusage` reports a session with no activity date (a non-Claude agent row, or one whose entries lack timestamps); the session shows "unknown" instead of failing the entire list

### Changed

- Schema validation failures now report the `ccusage` version and a redacted structural fingerprint of the output (field names and value types, never values), so version-specific schema drift is diagnosable from an error report alone

## [Monochrome menu bar icon] - 2026-06-02

### Added

- Added a menu bar preference to use a monochrome icon instead of the extension icon

## [ccusage v20] - 2026-05-25

### Added

- **Weekly usage view**: a "This Week" item in the main list and a matching menu bar section, with week-over-week cost and token deltas
- **Active block burn rate and projection**: the menu bar now shows a "Current Block" section with the projected total cost, spend so far, $/hour burn rate, and time left in the 5-hour window
- **Multi-agent visibility**: when `ccusage` reports usage from more than one coding agent (Claude, Codex, Gemini, etc.), the daily and weekly detail panels show the contributing agents
- **Menu bar status options**: "Weekly Cost" and "Block Projection" added to the dropdown next to the icon

### Fixed

- Restored daily, monthly, session, and total views, which broke with `ccusage` v20's renamed row fields (`period`, nested `metadata`, `session` array)
- "Resets in" rows in the Usage Limits detail panel use `·` instead of `||` so the separator no longer reads like a JavaScript operator

## [v2.3.2] - 2026-04-24

### Added

- Menu bar command now auto-refreshes every 5 minutes in the background, so usage data stays up to date without requiring a manual click

## [v2.3.1] - 2026-04-23

### Fixed

- CLI data (daily, monthly, total, session) now auto-refreshes on the configured interval instead of only updating on manual revalidation

## [v2.3.0] - 2026-03-23

### Added

- Rate Limits section restructured: each limit on a single row with inline progress bar in the title and percentage + reset time in the subtitle
- Progress bars use `▰▱` glyphs for cleaner, more uniform rendering
- Section header shows mode: `Rate Limits · Remaining` or `Rate Limits · Consumed`
- Per-model usage limit tracking for Sonnet and Opus in the Rate Limits section
- Working Time section in menu bar showing today's active coding duration vs. yesterday
- Rate limit backoff: automatically pauses API polling for 5 minutes after a 429 response
- Graceful handling when rate-limited: shows countdown to next retry (e.g. "Rate limited — retry in 4m 32s")
- Persistent cache for usage data — previous state is shown immediately on Raycast restart while fresh data loads in background
- Rate limits section shows countdown to next automatic refresh
- Day-over-day cost and token comparison in Today's Usage menu bar section
- Menu bar icon restored to full-color extension icon; today's usage shown as text next to it
- Menu bar command-specific preferences (via "Configure Command" item at bottom of dropdown):
  - **Menu Bar Status**: choose what appears next to the icon — Today's Usage (Cost + Tokens), Today's Cost, Monthly Cost, Today's Tokens, 5-Hour Limit %, 7-Day Limit %, Highest Utilization, or None
  - **Progress Bar Mode**: Remaining or Consumed
  - **Progress Bar Style**: Solid (`█░`), Blocks (`▰▱`), or ASCII (`#-`)
- Rate Limits section is hidden when authenticated via API key — it is only meaningful for OAuth (Claude Max plan) users
- "Configure Command" item at the bottom of the menu bar dropdown opens command preferences directly

### Fixed

- Menu bar no longer hides all usage data when a transient refresh error occurs
- Stale data warning no longer flashes on every Raycast restart — only shown after a fetch completes and data is genuinely old (rate-limited or error state)
- Fixed `extra_usage` schema validation failing when `used_credits` or `monthly_limit` are null
- Fixed optional limit windows (`seven_day_opus`, `seven_day_sonnet`) failing Zod validation when API returns explicit `null` instead of omitting the field
- `formatDuration` no longer shows seconds alongside minutes (e.g. "4m" not "4m 43s")

## [Fixed JSON parsing on first run] - 2026-03-21

- Added `extractJSON` helper to strip npx stdout noise (e.g. npm warnings) before parsing JSON
- Fixes "No output received from ccusage daily command" error on first run or cache refresh

## [v2.2.4] - 2026-03-16

### Changed

- Usage Limits errors now open a dedicated detail view with clearer fetch/parse diagnostics and a quick action to copy the error log
- Usage limit refresh failures now show actionable toasts with retry and copy-log actions while keeping previously fetched data available when possible

### Fixed

- Prevent runtime errors when the Claude usage limits API returns a `null` `resets_at` value
- Improved consistency of usage limit error handling across the UI and the `get-usage-limits` too

## [v2.2.3] - 2026-03-16

### Fixed

- Persisted usage limits availability between refreshes so the "Usage Limits" section does not flicker or disappear while OAuth authentication is being rechecked

## [v2.2.2] - 2026-03-04

### Fixed

- Hide "Usage Limits" details for setups of Claude Code that are not authenticated via OAuth

## [v2.2.1] - 2026-03-04

### Fixed

- `npx` path resolution for XDG-based `fnm` installs by detecting `fnm` in both legacy `~/.fnm` and `${XDG_DATA_HOME:-~/.local/share}/fnm` locations

## [v2.2.0] - 2026-02-18

### Added

- New "Claude Code Stats" background command that updates Raycast command subtitle with usage data every 5 minutes
- Configurable subtitle template with placeholders:
  - `{dailyCost}` - Today's cost (e.g., "$1.23")
  - `{dailyTokens}` - Today's total tokens (e.g., "2.34 MTok")
  - `{dailyInputTokens}` - Today's input tokens
  - `{dailyOutputTokens}` - Today's output tokens
  - `{dailyRatio}` - Today's output/input token ratio (e.g., "1.23x")
  - `{monthlyCost}` - This month's cost
  - `{monthlyTokens}` - This month's total tokens
  - `{monthlyRatio}` - This month's output/input token ratio
  - `{usageLimit}` - 5-hour API usage limit percentage (e.g., "30%")

## [v2.1.2] - 2026-02-02

### Fixed

- Monthly cost projection now uses current month data instead of all-time totals

## [v2.1.1] - 2026-01-30

### Added

- Custom npx path now supports tilde (`~`) expansion for home directory paths

## [v2.1.0] - 2026-01-27

### Added

- Real-time Claude API usage limits monitoring with 5-hour and 7-day utilization tracking
- AI tool (`get-usage-limits`) for querying usage limits programmatically
- Secure macOS Keychain integration for Claude Code access token retrieval
- Stale data handling with visual warnings when API calls fail
- Usage Limits component in main view with detailed metadata display
- Menu bar integration showing usage limit percentages and reset times
- Manual refresh action for usage limits data
- Usage Limits option in default view preferences

### Changed

- Updated menu bar to include dedicated Usage Limits section
- Enhanced error handling for credential management and API failures
- Improved visual consistency with black/white gauge icons

## [v2.0.3] - 2025-11-07

### Added

- Direct ccusage command execution option for network environments with npx connectivity issues
- Node.js version sorting in PATH resolution to prioritize latest versions
- Enhanced PATH resolution for improved npx binary discovery across Node.js installations

### Changed

- Simplified project dependencies by removing usehooks-ts package
- Improved CLI execution flexibility with configurable command options

### Fixed

- Enhanced compatibility with various Node.js version managers (nvm, fnm, volta)

## [v2.0.2] - 2025-07-07

### Fixed

- [https://github.com/raycast/extensions/issues/20056](https://github.com/raycast/extensions/issues/20056)
- Fixed an issue where an unexpected node execution environment was selected depending on the user's environment when the `customNpx` preference was set, causing commands to not run properly.

## [v2.0.1] - 2025-06-25

### Fixed

- Fixed extension crashes on initial load when no cached data is available
- Resolved runtime errors that occurred after clearing Raycast cache
- Improved loading state indicators to show "Loading..." instead of "No data" during data fetch

## [v2.0.0] - 2025-06-24

### Added

- AI Extension Support: Comprehensive integration with Raycast AI Extensions for Claude models

### Changed

- Major architecture refactor: redesigned extension with layered hook architecture
- Improved type safety and data validation throughout the codebase
- Enhanced error handling and user guidance for system configuration

## [v1.0.2] - 2025-06-20

- Cleaned up unused dependencies and exports detection
- Improved development workflow efficiency

## [v1.0.1] - 2025-06-18

- Housekeep Knip config

## [Initial Release] - 2025-06-18

- Real-time Claude Code usage monitoring
- Daily usage tracking with token and cost breakdown
- Session history with model-specific indicators (Opus, Sonnet, Haiku)
- Cost analysis and projections
- Model-wise usage statistics
- Menu bar integration for quick access
- npx-based execution with custom path configuration support
- Integration with ccusage CLI tool for data fetching
