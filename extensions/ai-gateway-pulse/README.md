# AI Gateway Pulse

Monitor any authorized **OpenAI-compatible API gateway** directly from Raycast: probe live `/v1/models` latency and available models, scan `$0`/token high-context (`>=128k`) text models on OpenRouter, and compare cost-optimal model routes (`$/1k calls` saved plus fallback chains).

## Commands

### 1. Gateway Status

- Probes your configured OpenAI-compatible gateway `/v1/models` endpoint (supports root URL, `/v1`, or `/v1/models`).
- Displays HTTP status, response latency in milliseconds, model count, and searchable model metadata.
- Copies probe summaries, endpoint URLs, and model IDs directly from the list.
- When `Gateway Base URL` is empty, displays an onboarding prompt without issuing background requests.

### 2. Cost-Optimal Model Router

- Fetches public model pricing from OpenRouter (`https://openrouter.ai/api/v1/models`).
- Compares your baseline model (default `anthropic/claude-sonnet-4.5`) against lower-cost and `$0` text-output models meeting minimum context requirements for an `8,000` input / `2,000` output token workload.
- Switches between **Savings Comparison**, **Free Text Models (`>=128k` ctx)**, and **Free Text Models (`>=256k` ctx)**.

## Preferences

- **Gateway Type**: `OpenAI-Compatible (Generic)` (default), `LiteLLM Proxy`, `Ollama / Local OpenAI-Compatible`, or `Custom OpenAI-Compatible`.
- **Gateway Base URL**: Root URL or `/v1` endpoint of your authorized OpenAI-compatible gateway (for example `http://127.0.0.1:8080`).
- **Gateway API Key**: Optional password-masked Bearer token sent only to your configured gateway `/v1/models` endpoint.
- **Default Baseline Model**: OpenRouter model ID used as the baseline cost benchmark.

## Authorized Usage & Compliance

- This extension is a generic utility for monitoring OpenAI-compatible API gateways and comparing public OpenRouter model pricing.
- You must only connect to API gateways and endpoints that you are authorized to access.
- You are responsible for ensuring your gateway setup and API usage comply with the Terms of Service and acceptable use policies of all upstream model providers (including OpenAI, Anthropic, Google, and OpenRouter).

## Privacy & Credentials

- No API keys, tokens, or default gateway endpoints are bundled with this extension.
- Gateway API keys are sent only to your configured gateway `/v1/models` endpoint and are omitted from copied output.

## Related Open-Source Tooling

This extension is fully standalone. An optional open-source MIT MCP server with similar probing and cost-routing helpers is available at [talkingape/llm-cost-router-mcp](https://github.com/talkingape/llm-cost-router-mcp).
