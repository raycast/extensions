# AI Gateway Pulse

Monitor your **sub2api**, **new-api / one-api**, or **LiteLLM** OpenAI-compatible gateway directly from Raycast: check live `/v1/models` latency and available models, scan `$0`/token high-context (`>=128k`) text models on OpenRouter, compare cost-optimal model routes (`$/1k calls` saved plus fallback chains), and copy companion MCP server client configuration.

## Commands

### 1. Gateway Status

- Probes your configured gateway `/v1/models` endpoint (supports root URL, `/v1`, or `/v1/models`).
- Displays HTTP status, response latency in milliseconds, model count, and searchable model metadata.
- When `Gateway Base URL` is empty, displays an onboarding prompt without issuing background requests.

### 2. Cost-Optimal Model Router

- Fetches public model pricing from OpenRouter (`https://openrouter.ai/api/v1/models`).
- Compares your baseline model (default `anthropic/claude-sonnet-4.5`) against lower-cost and `$0` text-output models meeting minimum context requirements for an `8,000` input / `2,000` output token workload.
- Switches between **Savings Comparison**, **Free Text Models (`>=128k` ctx)**, **Free Text Models (`>=256k` ctx)**, and **Companion MCP Config**.

## Preferences

- **Gateway Type**: `sub2api`, `new-api / one-api`, `LiteLLM Proxy`, or `Custom OpenAI-Compatible`.
- **Gateway Base URL**: Your gateway base URL (for example `http://127.0.0.1:8080`).
- **Gateway API Key**: Optional password-masked Bearer token sent only to your configured gateway `/v1/models` endpoint.
- **Default Baseline Model**: OpenRouter model ID used as the baseline cost benchmark.
- **Companion MCP License Key (Optional)**: Optional key inserted into copied `mcpServers` configuration JSON.

## Companion MCP Server

This extension works standalone and also pairs with the open-source MIT companion MCP server:

- **Repository**: [talkingape/llm-cost-router-mcp](https://github.com/talkingape/llm-cost-router-mcp)
- **Optional Pro License**: [AI Cost-Router MCP Pro](https://payhip.com/b/AgDFy)
- **Tools**: `probe_openai_gateway`, `list_free_high_context_models`, `recommend_cost_optimal_route`, `get_savings_and_entitlement`.

## Privacy & Credentials

- No API keys, tokens, or default gateway endpoints are bundled with this extension.
- Gateway API keys are omitted from copied output. MCP configuration copies include your optional MCP license key; remove it before sharing the configuration.
