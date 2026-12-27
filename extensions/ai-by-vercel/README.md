# AI by Vercel

A Raycast extension that integrates the capabilities of Vercel AI Gateway directly into Raycast.

## Features

- **Ask Vercel AI**: Query AI models directly through Vercel's AI Gateway
- **Compare Models**: Ask the same question to multiple AI models and compare their responses
- **Conversation Management**: Save and manage your AI conversations
- **Flexible Model Selection**: Choose from any AI model supported by Vercel AI Gateway

## Setup

1. Install the extension from Raycast Store
2. Open [AI Gateway API Keys](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys) and click **Create key**.
3. Enter your API key in extension preferences and optionally pin your preferred models.

To use these models in Raycast AI, you need Raycast Pro. Enable model access under **Settings → Extensions → AI by Vercel**. Both Ask commands work with your AI Gateway key alone.

## Configuration

- **AI Gateway API Key** (required): Your Vercel AI Gateway API key
- **Pinned Models** (optional) puts the listed models first in Ask and Compare when using the full catalog. The default is `openai/gpt-oss-120b`.

To pin multiple models, enter their IDs in order, separated by commas, e.g. `openai/gpt-oss-120b,anthropic/claude-haiku-4.5`.

Browse available models at: https://vercel.com/ai-gateway/models

## Token Pass

Eligible models appear twice in the full catalog. **(Vercel)** uses [normal Gateway routing](https://vercel.com/docs/ai-gateway/token-pass/models-and-routing), which can fall back to AI Gateway credits. **(Vercel Token Pass)** uses only the `token-pass` provider, even when **Use Token Pass only** is off.

With an active [Vercel Token Pass](https://vercel.com/docs/ai-gateway/token-pass), enable **Use Token Pass only** in extension preferences and run **Refresh Vercel AI Models**. Raycast AI and both Ask commands then show only eligible models and ignore **Pinned Models**.

This mode routes requests exclusively to `token-pass`. If the allowance runs out or the provider is unavailable, requests fail without falling back to paid providers. For an account-level safeguard, use a key with **Restrict to Token Pass only** enabled. To restore the full catalog, disable the preference and refresh again. Standard keys can then use AI Gateway credits.

Raycast refreshes the models available to your key in the background when model access is enabled. Both Ask commands can also fetch the catalog when it is off.

## Reasoning Effort

Raycast AI and both Ask commands offer the reasoning levels supported by each model, with **High** selected by default when available. Compare shows only levels shared by all selected models.
