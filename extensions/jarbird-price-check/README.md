# Jarbird Price Check

Search live OpenRouter list and `:batch` prices alongside [Jarbird](https://jarbird.com/) admitted relay spot rates for Claude (including Opus 5.6 and Sonnet 5.6), GPT, and Gemini models directly from Raycast.

## Features

- **Zero API keys required:** Reads only the public keyless `GET https://jarbird.com/api/v1/sightings` endpoint.
- **Live spread & cache detail panel:** Inspect OpenRouter list input/output/cache-read/cache-write rates, OpenRouter 24h `:batch` rates (where available), Jarbird admitted spot rates (`0%` beta markup, capped at OpenRouter list), and the best admitted relay bird.
- **Fast filtering:** Filter by all models, discounted-only routes, Anthropic, OpenAI, or Google.
- **1-click actions:**
  - Copy `https://jarbird.com/api/v1` (OpenAI-compatible base URL)
  - Copy canonical Model ID (e.g. `anthropic/claude-opus-5.6`)
  - Open [https://jarbird.com/pricing/](https://jarbird.com/pricing/)
  - Open model docs (`https://jarbird.com/docs/models/<id>/`) or relay safety docs (`https://jarbird.com/safety/`)

## Privacy & Pricing Notes

- This extension sends no prompts, credentials, or personal data; it only performs read-only `GET` requests to `https://jarbird.com/api/v1/sightings`.
- When routing traffic through Jarbird, ordinary discount relays can observe and may log prompts and completions. Pass `{"provider": {"zdr": true}}` for private/PII traffic (routed off discount relays at OpenRouter list price; see [jarbird.com/safety/](https://jarbird.com/safety/)).
- Automatic relay failover applies before streaming starts.
