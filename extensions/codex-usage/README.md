# Codex Usage & Limits

A native Raycast widget for your ChatGPT credit balance, plan allowance, and reset countdown. It appears above the results whenever you open Raycast with an empty search field.

![Weekly allowance, reset countdown, credit balance, and session tokens across two pages in Raycast](media/usage-readings.png)

## What you see

| Reading                        | Meaning                                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **Weekly left** or **5h left** | The remaining percentage of an account usage window. Hover to see when it resets. Available windows depend on your account. |
| **Week reset** or **Reset in** | Time until the next reset, preferring the weekly usage window when reported. Hover for the scheduled reset time.            |
| **Credits left**               | The credit balance reported by ChatGPT for the active account or workspace.                                                 |
| **Session tokens**             | Cumulative tokens reported for that conversation. This includes repeated input across model requests.                       |

Use two-thirds width or larger to see the primary allowance, reset countdown, and credit balance together in **Nested Rings** or **Numbers Only**. A half-width card shows the allowance and reset countdown on the first page. With these sample data, the second page shows the credit balance and session tokens. Use **⌘⇧↑** and **⌘⇧↓** to switch pages.

In **Configure Widget**, use **Indicator Style** to switch between **Nested Rings**, **Dials**, and **Numbers Only**. **Accent Color** sets a pair of neighboring shades for the rings and dials. Dials show whole percentages and a short reset countdown. Hover for the exact reset time, or open the dashboard for credit usage and the latest session token total.

![Three Root Search widget styles with sample data](media/root-search-widget.png)

## Open the dashboard

Click the widget or select it and press **Enter** to open **Codex Usage & Recent Chats** in Raycast. You can also search for that command directly. Raycast may ask you to confirm the launch if it opens the command through its deeplink.

- Search your recent local Codex chats by title or project. Select a chat and press **Enter** to open it in the ChatGPT desktop app. The action panel also offers the chat link, a Codex CLI resume command, and the project folder when available.
- **Credit Usage** shows the balance, saved limit resets, and current monthly credit spending when the server reports them. **Open ChatGPT Usage** opens the account page. For detailed credit history, use **Settings → Usage & billing → Analytics** in the desktop app.
- Press **⌘R** to refresh the dashboard. The widget has its own **Refresh Usage** action.

## Requirements

- Raycast **2.16 or later** on macOS.
- An existing installation of the Codex CLI or the ChatGPT desktop app with bundled Codex. Sign in with your ChatGPT account in either client to see plan allowances.
- A local Codex conversation with recorded token usage to see session tokens.

The widget finds Codex on `PATH`, in standard Homebrew and standalone install locations, or in your desktop app bundle. For a custom install, use **Open Extension Settings** to point **Codex Executable** to a trusted Codex binary or **Codex Home** to your Codex data directory. Regular browser chats and cloud-only sessions have no local token record. Codex used with an API key can show local conversation tokens. API billing and API rate limits live in the [OpenAI Platform](https://platform.openai.com/settings/organization/limits).

## Develop and test locally

Install Node.js **22.22.2 or later** and npm. Sign in to Raycast to use its developer commands.

```sh
npm ci
npm run dev
```

Open **Manage Widgets** in Raycast, add **Codex Usage & Limits**, then clear the search field. Development mode rebuilds the widget when you save. The widget action **Show Widget Error** and the development terminal show Raycast diagnostics.

```sh
npm run check
npm test
npm run lint
npm run build
npx ray bundle --output codex-usage.rayext
```

The tests cover quota and credit parsing, recent chat metadata, reset countdowns and cumulative tokens, partially written rollouts, and a signed-out App Server response.

## Data and privacy

The extension starts the installed `codex app-server` over standard input and output. It reads account usage via `account/rateLimits/read` and requests recent chats scoped to the current account via `thread/list`. For cumulative token totals, it reads `token_count` events from rollout files inside the configured Codex sessions directory. The widget displays numeric usage. The dashboard renders chat titles, project names, and update times from `thread/list`. It does not show message previews. The extension delegates authentication and the account usage request to Codex and does not open `auth.json`, request browser cookies, or start a model turn. Raycast caches the display values as part of normal widget operation.

The account allowance is a percentage from OpenAI's usage endpoint. The token figures apply to the selected local conversation. OpenAI describes shared ChatGPT and Codex plan allowances in its [usage limits guide](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits).
