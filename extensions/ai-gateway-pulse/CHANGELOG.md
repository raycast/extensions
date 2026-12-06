# AI Gateway Pulse Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Add Gateway Status command to probe `/v1/models` latency and inspect available models across `sub2api`, `new-api`, `LiteLLM`, and custom OpenAI-compatible gateways.
- Add Cost-Optimal Model Router command to scan free high-context (`>=128k` / `>=256k`) text models on OpenRouter, compare savings per 1,000 calls, and build fallback chains.
- Support one-click copying of companion MCP client JSON (`talkingape/llm-cost-router-mcp`) and dual-chain x402 Native USDC specs (X Layer primary, Base fallback).
