# AgentAPIGate for Raycast

Browse AgentAPIGate APIs, convert any public webpage or PDF into clean LLM-ready Markdown, search Google Web in real time, and equip **Raycast AI** (`@agentapigate`) with live web search. Requires an AgentAPIGate account and API key.

## Pricing & Prepaid Credits

**AgentAPIGate is a paid, prepaid-credit API service** (`$5+` pay-as-you-go credits with `$0/month` subscription; new accounts include `$0.10` in starter trial credits upon signup at [agentapigate.ai/pricing](https://agentapigate.ai/pricing)):

- **Search API Catalog** (`search-catalog`) is **free** (`$0` per lookup).
- **Search Live Web** (`search-web`), **Extract Webpage Markdown** (`extract-webpage`), and the **Raycast AI Tool** (`@agentapigate` / `search-live-web`) deduct per-call credits from your prepaid balance (`$0` charged on empty or failed requests).
- In **Search Live Web**, searches run only when you explicitly press **Enter** to submit a query, preventing accidental credit usage while typing.

## Setup

1. Create an account and generate an API key (`aag_live_...` or scoped `aag_agent_...`) at [agentapigate.ai](https://agentapigate.ai).
2. Paste your API key into the **AgentAPIGate** extension preferences in Raycast.

## Commands & AI Tools

- **Search API Catalog** (`search-catalog`): Browse real-time web data APIs with USD price per call, P50 latency, and ready-to-run copyable `cURL` snippets including required sample parameters.
- **Extract Webpage Markdown** (`extract-webpage`): Turn any public URL or PDF into clean Markdown ready to paste into an LLM prompt.
- **Search Live Web** (`search-web`): Explicit-submit Google Web SERP lookup inside Raycast with instant Markdown detail preview.
- **AI Tool: `@agentapigate` (`search-live-web`)**: Ask Raycast AI `@agentapigate what are the latest Model Context Protocol specifications?` to pull live web citations on demand.
