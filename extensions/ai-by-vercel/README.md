# AI by Vercel

A Raycast extension that integrates the capabilities of Vercel AI Gateway directly into Raycast.

## Features

- **Ask Question**: Query AI models directly through Vercel's AI Gateway
- **Compare AI Models**: Ask the same question to multiple AI models and compare their responses
- **Conversation Management**: Save and manage your AI conversations
- **Flexible Model Selection**: Choose from any AI model supported by Vercel AI Gateway

## Setup

1. Install the extension from Raycast Store
2. Open [AI Gateway API Keys](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys) and click **Create key**.
3. Enter your API key in extension preferences and optionally pin your preferred models.

To use these models in Raycast AI, you need Raycast Pro. Enable model access under **Settings → Extensions → AI by Vercel**. Ask Question and Compare AI Models work with your AI Gateway key alone.

## Configuration

- **AI Gateway API Key** (required): Your Vercel AI Gateway API key
- **Pinned Models** (optional) puts the listed models first in Ask and Compare when using the full catalog. The default is `openai/gpt-oss-120b`.

To pin multiple models, enter their IDs in order, separated by commas, e.g. `openai/gpt-oss-120b,anthropic/claude-haiku-4.5`.

Browse available models at: https://vercel.com/ai-gateway/models

## Token Pass

Eligible models appear twice in the full catalog. **(Vercel)** uses [normal Gateway routing](https://vercel.com/docs/ai-gateway/token-pass/models-and-routing), which can fall back to AI Gateway credits. **(Vercel Token Pass)** uses only the `token-pass` provider, even when **Use Token Pass only** is off.

With an active [Vercel Token Pass](https://vercel.com/docs/ai-gateway/token-pass), enable **Use Token Pass only** in extension preferences and run **Refresh AI Models**. Raycast AI, Ask Question, and Compare AI Models then show only eligible models and ignore **Pinned Models**.

This mode routes requests exclusively to `token-pass`. If the allowance runs out or the provider is unavailable, requests fail without falling back to paid providers. For an account-level safeguard, use a key with **Restrict to Token Pass only** enabled. To restore the full catalog, disable the preference and refresh again. Standard keys can then use AI Gateway credits.

Raycast refreshes the models available to your key in the background when model access is enabled. Ask Question and Compare AI Models can also fetch the catalog when it is off.

## Credits

In **Manage Widgets**, add either or both cards. Token Pass fits three rows on a narrow card. On a narrow AI Gateway card, page to the second metric.

<img src="./media/token-pass.png" alt="Token Pass with monthly and five-hour usage left and the next reset" width="186"> <img src="./media/gateway-credit.png" alt="AI Gateway Credits, first page showing the team balance" width="186"> <img src="./media/gateway-spend.png" alt="AI Gateway Credits, second page showing lifetime spend" width="186">

- **Token Pass** shows the percentage left this month and in the current five-hour window. **Next reset** shows the earliest upcoming reset in local time. For later dates it includes the month and day. The subscription fee is separate from this usage. The window draws from the same monthly allowance. If the API omits the monthly grant, the widget uses [Vercel's 20% window limit](https://vercel.com/docs/ai-gateway/sdks-and-apis/rest-api#check-credit-balance) to calculate it. When the monthly grant and window limit are both missing, the widget shows the unused plan allowance in USD with “left”. A dash means the reading itself is unavailable. Without a window, or when the monthly credit runs out, the remaining rows show the monthly reset and the last update time.
- **AI Gateway Credits** shows the team's available balance under **AI Gateway Credit** and all-time usage under **Lifetime Spend**. The balance excludes Token Pass.

The cards refresh in the background every 15 minutes. Use **Refresh Credits** for a fresh reading or open the corresponding Vercel dashboard from the card. Token Pass can still show usage when the team runs out of Gateway credits. After a failed refresh, Token Pass labels saved usage **Cached**. If the last check found no pass, the card shows **Token Pass Unavailable** and the last check time until it can verify the subscription again. Gateway marks cached readings with a clock.

In Raycast AI, mention **AI by Vercel** and ask “What percentage of my Token Pass usage is left?” or “What's my AI Gateway balance?” **Get Credits** reads [team credits](https://vercel.com/docs/ai-gateway/sdks-and-apis/rest-api#check-credit-balance) with your existing AI Gateway key and returns those figures to your chat. Neither the widgets nor the tool start a model generation.

## Ask AI by Vercel

Open **Ask AI by Vercel** in Raycast or mention **@ai-by-vercel** in Raycast AI. Examples:

- “What percentage of my monthly allowance and 5-hour limit is left?”
- “Which models are available with Token Pass?”
- “Ask GLM 5.4 using Token Pass to explain binary search in one sentence.”
- “Compare the answers from GLM 5.4 and Kimi K3 using Token Pass. Ask both to explain binary search.”

**List AI Models** searches the same catalog as the commands, with pinned models first. **Ask AI Model** and **Compare AI Models** supply Raycast with the selected routes and question for confirmation. Raycast may run tools without displaying a prompt. Each distinct route receives one question. Standard routes can use Gateway credits. A route starting with `token-pass/` only uses included usage. Availability depends on your team and settings.

## Reasoning Effort

Raycast AI, Ask Question, and Compare AI Models offer the reasoning levels supported by each model, with **High** selected by default when available. Compare shows only levels shared by all selected models.
