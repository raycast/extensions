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
3. Configure your preferred AI model(s) in extension preferences

## Configuration

- **AI Gateway API Key** (required): Your Vercel AI Gateway API key
- **AI Model** (optional): Specify one or multiple models separated by commas (default: `openai/gpt-oss-120b`)

Browse available models at: https://vercel.com/ai-gateway/models

## Token Pass

Raycast AI labels eligible models **(Vercel · Token Pass)** and other AI Gateway models **(Vercel)**. The label indicates eligibility. With a standard key, requests can still use AI Gateway credits.

With an active [Vercel Token Pass](https://vercel.com/docs/ai-gateway/token-pass), enable **Use Token Pass only** in extension preferences and run **Refresh Vercel AI Models**. Both Ask commands use the featured models instead of the **AI Model** preference.

This mode routes requests exclusively to `token-pass`. If the allowance runs out or the provider is unavailable, requests fail without falling back to paid providers. For an account-level safeguard, use a key with **Restrict to Token Pass only** enabled. To restore the full catalog, disable the preference and refresh again. Standard keys can then use AI Gateway credits.
