# Agent Usage

Track usage across your AI coding agents in one place.

![Agent Usage Screenshot](metadata/agent-usage-1.png)
![Agent Usage Screenshot](metadata/agent-usage-5.png)

## Features

- **Multi-Agent Support** - View usage for AIHubMix, Amp, Antigravity, Claude, ClinePass, Codex, Copilot, Cursor, DeepSeek, Droid, Gemini, Grok, Kimi, MiniMax, MinimaxCN, Mistral, OpenCode Go, OpenRouter, Raycast, Synthetic, Vercel Token Pass, and z.ai (GLM)
- **Multi-Account Support** - Manage multiple API keys per provider with named accounts ("Work", "Personal", etc.)
- **Quick Overview** - See remaining quotas and usage at a glance with ASCII progress bars
- **Detailed Breakdown** - Expand each agent for full usage details
- **Menu Bar** - Quick overview with Claude and Codex rate-limit submenus; other agents support click-to-navigate
- **Root Search Widget** - Up to three agents in Root Search, each as its tinted logo inside a progress ring that fills with quota
- **Zero Config** - Most agents are auto-detected from local credentials
- **OpenCode Integration** - Auto-detect credentials from OpenCode for supported providers, with visual indicator showing which account is currently active in OpenCode
- **Refresh & Copy** - Quickly refresh data or copy usage details to clipboard
- **Customizable** - Show/hide agents, reorder list, and configure display preferences

### Menu Bar Rate Limits

Hover over a Claude or Codex account in the menu bar to see its **5-Hour** and **7-Day** limits, progress bars,
percentages, and reset countdowns when the API reports those windows. Missing windows are hidden. Choose **Open Details** in the submenu to open that account in Agent Usage.

The existing **Percentage Display** preference controls both the percentages and bars. **Remaining** is the default;
**Used** displays the submenu heading **Rate Limits · Consumed**. If neither window is reported, the submenu shows
**No rate limits reported**, which does not imply unlimited usage. Countdown
values update with usage refreshes rather than ticking every second. Click a quota row to refresh all accounts of that
provider; **↻** precedes the time until the quota resets, not a separate button. Loading rows are not actionable, and
error or empty states offer **Refresh Usage** to retry. **Open Details** remains a separate action. Use **Refresh All**
to update every visible provider.

### Agent Usage Widget

Add **Agent Usage** from **Manage Widgets** to see up to three agents in Root Search. Each agent's logo is drawn in
its progress ring's color, and the ring, logo and percentage turn yellow past 50% used and red past 80% used, with the
agent name beside it. The percentage says what it measures, such as **57% left** or **43% used**.

Configure it from the widget's own settings (**Configure Widget** in the card's actions):

- **Agent 1–3** - Pick an agent and the quota to track: its tightest limit, a 5-hour, weekly or monthly window, or a
  provider-specific quota such as Mistral API vs Vibe & Studio, Gemini Pro vs Flash, or Cursor Auto vs API. The same
  agent can fill several slots. **Auto** picks the next visible agent; **None** hides the slot.
- **Fill By** - Fill the rings up with usage or drain them with remaining quota, or follow **Percentage Display**.
- **Show account or agent name** / **Show reset time** - The account label replaces the agent name when available. Hover over the gauge for the full name and usage details.

Pick the same provider and quota in multiple slots to show its accounts in order. To pick specific accounts, use
**Choose Widget Accounts** in the widget's **⌘K** menu. **Auto** agent slots use the first available account.
If a selected account is unavailable, the widget uses the next available account until the selected one returns.

Click an agent to open its details. The widget refreshes every 5 minutes in the background and every minute while
visible.

## Supported Agents

| Agent                 | Data Source                                  | Manual Key | OpenCode | Env Var | Multi-Account | Setup                                                                                                                                                                            |
| --------------------- | -------------------------------------------- | :--------: | :------: | :-----: | :-----------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AIHubMix**          | AIHubMix user self API                       |     ✓      |    —     |    ✓    |       —       | Paste the Access Key from https://console.aihubmix.com/setting, or set `AIHUBMIX_ACCESS_KEY`                                                                                     |
| **Amp**               | Local SQLite database                        |     —      |    —     |    —    |       —       | Auto-detected from local database                                                                                                                                                |
| **Claude**            | Anthropic OAuth Usage API                    |     —      |    ✓     |    —    |       ✓       | Run `claude` to log in, and add extra `CLAUDE_CONFIG_DIR` paths under **Additional Claude Homes** for more accounts                                                              |
| **ClinePass**         | Cline API                                    |     ✓      |    —     |    —    |       ✓       | Auto-detected from the local Cline login, or add a user ID and API key via Manage Accounts                                                                                       |
| **Codex**             | OpenAI API                                   |     ✓      |    —     |    —    |       ✓       | Run `codex login`, add additional `CODEX_HOME` paths in preferences, or paste a token manually                                                                                   |
| **Copilot**           | GitHub Copilot internal API                  |     ✓      |    —     |    ✓    |       ✓       | Add named accounts, sign in with GitHub CLI, or use `GH_TOKEN`/`GITHUB_TOKEN`                                                                                                    |
| **Cursor**            | Cursor API                                   |     ✓      |    —     |    —    |       —       | Auto-detected from Cursor app login, or paste cookie header in preferences                                                                                                       |
| **DeepSeek**          | DeepSeek balance API                         |     ✓      |    ✓     |    ✓    |       —       | Use OpenCode `deepseek`, set `DEEPSEEK_API_KEY`/`DEEPSEEK_KEY`, or paste an API key                                                                                              |
| **Droid**             | Factory AI API                               |     —      |    —     |    —    |       —       | Run `droid` command to login                                                                                                                                                     |
| **Gemini**            | Local state file                             |     —      |    —     |    —    |       —       | Auto-detected from local state                                                                                                                                                   |
| **Grok**              | grok.com billing API                         |     —      |    —     |    —    |       —       | Auto-detected from `~/.grok/auth.json` after `grok login`                                                                                                                        |
| **Kimi**              | Moonshot API                                 |     ✓      |    ✓     |    —    |       ✓       | Use OpenCode `Kimi For Coding (kimi.com)`, or paste token from https://www.kimi.com/code/console                                                                                 |
| **Antigravity**       | Google API                                   |     —      |    —     |    —    |       —       | Auto-detected from local API                                                                                                                                                     |
| **Synthetic**         | Synthetic API                                |     ✓      |    ✓     |    —    |       ✓       | Use OpenCode `synthetic`, or paste API key from https://synthetic.new/billing                                                                                                    |
| **MiniMax**           | MiniMax API                                  |     ✓      |    ✓     |    ✓    |       —       | Use OpenCode `minimax-coding-plan`, set `MINIMAX_API_KEY` env var, or paste token in preferences                                                                                 |
| **MinimaxCN**         | MinimaxCN API (国内版)                       |     ✓      |    —     |    ✓    |       —       | Set `MINIMAX_CN_API_KEY` env var, or paste token in preferences                                                                                                                  |
| **Mistral**           | Mistral billing API                          |     ✓      |    —     |    —    |       —       | Create a Vibe CLI key and paste it into the **Mistral Vibe API Key** preference. [Mistral setup guide](https://docs.mistral.ai/vibe/code/cli/api-keys-profiles)                  |
| **OpenCode Go**       | OpenCode API                                 |     ✓      |    ✓     |    —    |       —       | Select OpenCode Go when running `opencode auth login`, or paste your subscribed account's API key into the OpenCode Go API Key preference. The manual preference takes priority. |
| **OpenRouter**        | OpenRouter credits API                       |     ✓      |    ✓     |    ✓    |       —       | Use OpenCode `openrouter`, set `OPENROUTER_API_KEY`/`OPENROUTER_KEY`, or paste an API key                                                                                        |
| **Raycast**           | Raycast website credits API                  |     ✓      |    —     |    —    |       —       | Paste the `__raycast_session` cookie from https://www.raycast.com/settings in preferences                                                                                        |
| **Vercel Token Pass** | Vercel AI Gateway credits API (`token_pass`) |     ✓      |    —     |    —    |       —       | Paste a standard AI Gateway API key from a team with Token Pass. Only the Token Pass allowance is shown; AI Gateway credits are ignored                                          |
| **z.ai (GLM)**        | Zhipu API                                    |     ✓      |    ✓     |    ✓    |       ✓       | Paste token, use OpenCode `zai-coding-plan`, or set `ZAI_API_KEY`/`GLM_API_KEY` env var                                                                                          |

**Legend:**

- **Manual Key** — Enter API key/token directly in Raycast extension preferences
- **OpenCode** — Auto-detected from `~/.local/share/opencode/opencode.db` (OpenCode 2.x) or `auth.json` in the same folder (1.x). `XDG_DATA_HOME` and `OPENCODE_DB` are respected when Raycast can see them
- **Env Var** — Auto-detected from shell environment variables
- **Multi-Account** — One row per account: auto-discovered from local logins and extra home directories, plus named accounts added via the "Manage Accounts" action (⌘M) where the provider takes a manual key

### ClinePass Credentials

ClinePass reads the shared Cline login from `~/.cline/data/settings/providers.json`, with `~/.cline/data/secrets.json` supported as a legacy fallback. Expired file-backed sessions are refreshed through Cline and saved atomically to the source file while preserving unrelated settings. If Cline replaces the credential while Agent Usage is fetching, Agent Usage rereads the file and uses Cline's newer value instead of overwriting it.

Additional ClinePass accounts can be added from the in-view **Manage Accounts** action. Each manual account requires a Cline user ID beginning with `usr-` and an API key beginning with `sk_`.

### AIHubMix Credentials

Agent Usage shows your AIHubMix account balance. Copy the **Access Key** from [AIHubMix Settings](https://console.aihubmix.com/setting), then paste it into the **AIHubMix Access Key** extension preference, or set `AIHUBMIX_ACCESS_KEY` in your shell. The preference takes priority if both are set.

### DeepSeek Credentials

Agent Usage shows your DeepSeek API balance, including total, topped-up, and granted balances. Create an API key from the [DeepSeek Platform](https://platform.deepseek.com/api_keys), then configure it using one of these methods:

1. Paste it into the **DeepSeek API Key** extension preference
2. Sign in to DeepSeek through OpenCode using the `deepseek` provider
3. Set `DEEPSEEK_API_KEY` or `DEEPSEEK_KEY` in your shell environment

Manual preferences take priority, followed by OpenCode and environment variables.

### OpenRouter Credentials

Agent Usage shows the credits you have left on OpenRouter. Create a key from [OpenRouter Keys](https://openrouter.ai/settings/keys), then configure it using one of these methods:

1. Paste it into the **OpenRouter API Key** extension preference
2. Sign in to OpenRouter through OpenCode using the `openrouter` provider
3. Set `OPENROUTER_API_KEY` or `OPENROUTER_KEY` in your shell environment

Manual preferences take priority, followed by OpenCode and environment variables.

Which balance is shown depends on the key type. A **provisioning key** can read the account ledger (`/api/v1/credits`), so the row shows account-wide credits purchased minus credits used. A regular **inference key** cannot read that ledger, so Agent Usage falls back to the key endpoint (`/api/v1/key`) and shows that key's own spending cap instead — or `$X.XX used` when the key has no cap.

### Vercel AI Gateway Credentials (Token Pass)

Agent Usage shows the team's [Vercel Token Pass](https://vercel.com/docs/ai-gateway/token-pass) monthly allowance and, on the $5 tier, its 5-hour window. Create a **standard** AI Gateway API key in Vercel at `vercel.com` (**AI Gateway → API Keys**), then paste it into the **Vercel AI Gateway API Key** extension preference.

Only `token_pass` from `GET https://ai-gateway.vercel.sh/v1/credits` is used; AI Gateway credits (`balance` and `total_used`) are ignored. Token Pass-scoped API keys cannot read that endpoint (HTTP 403), so use a standard key from the same team. If the team has no active Token Pass, the row shows **No Token Pass**.

### Cursor Credentials

Sign in to Cursor to use its local session automatically. On Windows, Agent Usage reads the active token from `%APPDATA%\Cursor\User\globalStorage\state.vscdb`, with `%APPDATA%\Cursor\auth.json` as a fallback. On macOS it reads the Cursor state database. The **Cursor Cookie Header** preference overrides local discovery. Expired tokens require signing in again in Cursor, the extension does not refresh tokens or modify Cursor's credential stores.

### Raycast Credentials

Agent Usage shows your remaining Raycast AI credits, plan, and next renewal date. Sign in at [Raycast Settings](https://www.raycast.com/settings), copy the `__raycast_session` cookie value from your browser's developer tools, and paste it into the **Raycast Session Cookie** extension preference. A full Cookie header containing it also works.

## OpenCode Active Indicator

When you have multiple accounts configured for a provider (e.g., multiple Kimi API keys), the extension shows a ⚡ bolt icon next to the account that is currently being used by OpenCode. This helps you identify which account is actively being consumed.

The indicator appears in:

- **List View** — Green bolt icon in the accessory area with tooltip "Currently used in OpenCode"
- **Menu Bar** — ⚡ prefix before the account name

This works by comparing your stored account tokens with the keys stored by OpenCode in `~/.local/share/opencode`.

### Copilot Token

1. Use a GitHub OAuth token that the Copilot internal API accepts, such as the token from `gh auth token`
2. Agent Usage first reads the active GitHub CLI login with `gh auth token`
3. If GitHub CLI has no token, `GH_TOKEN` and `GITHUB_TOKEN` are shown as separate auto-detected accounts; Agent Usage resolves them from your login shell when Raycast doesn't inherit the shell environment
4. Add additional tokens as named accounts with the in-view **Manage Accounts** action
5. Standard personal access tokens may not work with `https://api.github.com/copilot_internal/user`

The legacy `Copilot Authorization Token` preference remains supported as a `Preference` account.

## Preferences

- **Visible Agents** - Toggle which agents to show in the list
- **Amp Display Mode** - Show remaining as amount or percentage
- **Agent Order** - Use `⌘⌥↑` / `⌘⌥↓` to reorder agents in the list

## Keyboard Shortcuts

| Shortcut | Action                          |
| -------- | ------------------------------- |
| `↵`      | Refresh usage data              |
| `⌘C`     | Copy usage details              |
| `⌘⇧C`    | Copy API key (when available)   |
| `⌘M`     | Manage Accounts (multi-account) |
| `⌘⌥↑`    | Move agent up                   |
| `⌘⌥↓`    | Move agent down                 |

## Development

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Build for production
npm run build

# Run linter
npm run lint
```

## Roadmap

More agents coming soon.

## License

MIT
