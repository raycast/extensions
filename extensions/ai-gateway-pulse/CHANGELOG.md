# AI Gateway Pulse Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Add Gateway Status command to probe `/v1/models` latency and inspect available models on any authorized OpenAI-compatible API gateway.
- Add Cost-Optimal Model Router command to scan free high-context (`>=128k` / `>=256k`) text models on OpenRouter, compare savings per 1,000 calls, and build fallback chains.
