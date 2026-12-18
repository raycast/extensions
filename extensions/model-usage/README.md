# Model Usage

Model Usage shows how much quota you have left and whether you’re likely to run out before your next reset. Compare agents and accounts in one Raycast view, choose the metrics on each card, or check usage from the menu bar.

Supports Claude Code, Codex, Cursor, Muse Code, Antigravity, Devin, OpenCode Go, OpenRouter, Ollama and GitHub Copilot.

![Model Usage overview showing all connected accounts](media/model-usage-1.png)

## Commands

- **Model Usage** shows usage for each account. Select **All models** to compare agents, or select an account for details. Available metrics vary by provider.
- **Show Model Usage in Menu Bar** shows usage and reset times for connected agents. Click a usage row in a submenu to refresh that agent. For Claude Code and Codex, this refreshes all accounts for that provider.
- **Refresh Model Usage** refreshes all connected agents at once. It also keeps usage current in the background, even with the menu bar off.

![Codex card: weekly quota, limit resets, tokens and usage pace](media/model-usage-2.png)

![Menu bar with the Claude Code submenu open](media/model-usage-3.png)

Background checks run about every 3 minutes by default. Change **Background Refresh Interval** to check less often. Claude Code reset credits and Codex token history update at most once an hour. If a provider limits requests or you lose your connection, Model Usage shows the last successful reading and its timestamp.

## Setup

Open **Model Usage**. The extension looks for existing sign-ins on your Mac. If you see **Set Up**, select the agent, follow the instructions and run **Check Again** (⌘R). Credentials entered in preferences take priority.

| Agent          | How to connect                                                          | Preference              |
| -------------- | ----------------------------------------------------------------------- | ----------------------- |
| Claude Code    | A Claude Code credentials file with `user:profile` access                 | Claude Code Access Token |
| Codex          | `codex login`                                                           | Additional Codex Homes  |
| Antigravity    | The `agy` CLI (`agy login`), running app or unexpired CLI token file      | —                       |
| Cursor         | The Cursor app's sign-in                                                | Cursor Cookie Header    |
| Devin          | `devin auth login`                                                      | Devin Token             |
| OpenCode Go    | `opencode auth login`, choosing OpenCode Go                             | OpenCode Go API Key     |
| Muse Code      | A Muse CLI auth.json file                                               | Muse Code Login Token   |
| OpenRouter     | OpenCode's `openrouter` login, `OPENROUTER_API_KEY` or `OPENROUTER_KEY` | OpenRouter API Key      |
| Ollama         | `OLLAMA_API_KEY`, or the local Ollama server                            | Ollama Cloud API Key    |
| GitHub Copilot | OpenCode, `GH_TOKEN`, `GITHUB_TOKEN` or `gh auth login`                 | GitHub Copilot Token    |

### Claude Code and Codex

Each account gets its own row. Add more `CLAUDE_CONFIG_DIR` or `CODEX_HOME` folders, separated by commas, in **Additional Claude Homes** or **Additional Codex Homes**.

Model Usage reads Claude Code’s `.credentials.json` where available. If the CLI keeps your sign-in in the macOS Keychain, Model Usage cannot read it. You can instead enter an OAuth access token with `user:profile` in **Claude Code Access Token**. This replaces default-home discovery. Additional homes are still checked. A manual token is separate from local account details and token logs.

Claude Code handles renewal for file-based sign-ins. Replace a manual token in preferences when it expires, then press ⌘R. Quotas and optional reset grants come from Anthropic’s OAuth usage endpoint. The provider may omit grants.

### Cursor

Model Usage reads Cursor’s local session from its state database and sends the session cookie only to cursor.com to request dashboard usage and account details. These endpoints are undocumented. If it isn't found, paste the `Cookie` header from a signed-in request to cursor.com into **Cursor Cookie Header**. When the session expires, sign in to Cursor again.

### Muse Code

Enter a device-code login token (`dca:…`) in **Muse Code Login Token** or use the CLI’s `~/.config/muse/auth.json` file (or `MUSE_AUTH_PATH`). If you choose file storage, run `TBH_CREDENTIAL_BACKEND=file muse login`. Dashboard API keys do not work. Muse reports usage after your first prompt.

### Antigravity

Model Usage tries the CLI and local app. When an unexpired CLI token file is available, it can also request quotas and account details from Google. Run `agy login` to renew an expired sign-in.

### Devin

Model Usage reads the token `devin auth login` saves in `~/.local/share/devin/credentials.toml` (or under `$XDG_DATA_HOME`). It uses the same quota request as the Devin CLI, which isn't a documented API and may change.

### OpenRouter

Create a key at [OpenRouter Keys](https://openrouter.ai/settings/keys). A provisioning key shows your account's remaining credits. A regular key shows its own spending limit, or the amount used when it has none.

### Ollama

With an [Ollama Cloud API key](https://ollama.com/settings/keys), Model Usage shows your included and purchased credits and when they reset. Without one, it shows the models loaded on your local Ollama server at `127.0.0.1:11434` and the memory they use.

### GitHub Copilot

Model Usage uses one GitHub.com account and shows its AI credits and chat and completion quotas. It relies on an internal GitHub endpoint that may change.

## All Models and Choose Metrics

Select **All models** and run **Choose Metrics** (`⌘⇧U`) to choose and reorder rows for each agent. Pace, history and token charts appear on individual cards by default. Turn them on in **Choose Metrics** to include them in the overview.

## Analytics

- **Pace** forecasts when a quota runs out (**Empty in**) from refreshes over the last six hours. It needs at least three readings spanning 15 minutes or more. An amber forecast means you may run out before the next reset.
- **History** compares each quota or balance with readings from around the same time yesterday and a week ago, when available.
- **Local tokens** counts Claude Code and Codex tokens from the last 30 days of session logs on your Mac, with model shares, cache use and an estimated API cost at standard prices. Token counts use UTC days. Turn off **Count Local Claude Code and Codex Tokens** to stop reading the logs. Codex can still report its own token totals.
- **Cloud reports** show daily activity for Ollama Cloud and for OpenRouter keys with activity access.

## Preferences

- **Percentage Display**: show quotas as the percentage left or used.
- **Menu Bar Shows** lets you choose the Bot icon or one agent’s logo and usage. Select **Do Not Show** to hide the item. **Refresh Model Usage** still runs in the background when enabled.
- **Background Refresh Interval**: 3, 5, 15 or 30 minutes, or an hour.

To reorder agents, use **Move Up** and **Move Down** (`⌘⌥↑` / `⌘⌥↓`) in Model Usage. Agents in use always come first.

## Privacy

Model Usage uses your existing sign-ins or the credentials you enter to request account and usage data directly from providers. The extension does not read the macOS Keychain or renew provider credentials. Model Usage ignores the model API key returned by Muse Code.

The extension caches usage, account details and rendered cards on your Mac. The usage cache is unencrypted and excludes authentication tokens and cookies. Local token counting is on by default. It saves totals by day and model without storing message text or uploading session logs.

## About

I built Model Usage while working on [Cuckoo](https://www.cuckoo.so), a real-time AI translator for global teams.

## Credits

Cards use [Geist](https://vercel.com/font) under the [SIL Open Font License](assets/GEIST-LICENSE.txt). Provider logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons) ([MIT](design/LOBE-ICONS-LICENSE.txt)), [Devicons](https://devicons.io/icons/codex/variants/), [Simple Icons](https://github.com/simple-icons/simple-icons), [UXWing](https://uxwing.com/github-copilot-icon/) and each provider's brand page. The Bot, action icons, status icons, and metric checkboxes come from [Lucide](https://lucide.dev/icons/) ([ISC and MIT](design/LUCIDE-LICENSE.txt)).
