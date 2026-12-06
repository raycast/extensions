# AIVideoWatch — Raycast Extension

Live verified AI video output-second pricing (`$/sec`) inside [Raycast](https://www.raycast.com) — powered by [AIVideoWatch](https://aivideowatch.com).

Compare **90 AI video platforms** and **32 canonical models** — spotlighting **[Seedance 2.5](https://aivideowatch.com/models/seedance-2-5)**, **[HappyWan (Wan 4.0)](https://aivideowatch.com/models/happywan)**, and independent **[anti-deception billing audits](https://aivideowatch.com/methodology)** — with **zero API key required**.

## Commands

| Command | Description |
| --- | --- |
| **Compare AI Video Models** | Browse all 32 tracked models, filter spotlight models (`Seedance 2.5`, `HappyWan`), inspect arbitrage spread multiples, and drill into cheapest verified retail subscription and pay-per-second API providers. |
| **Search AI Video Platforms** | Filter 90 AI video platforms by category (Multi-Model Aggregators, Pay-Per-Second APIs, First-Party Studios, Hybrid Suites, Avatar/UGC), inspect Value Scores, 1080p `$/sec`, and entry-tier lock flags. |
| **Clip Cost Calculator** | Enter model, clip duration (seconds), clip count, resolution, and billing type to calculate exact clip & batch USD budgets with savings vs. market median. |

## Local Development & Verification

```bash
npm install
npm run typecheck
npm test
```

## Data Source & Attribution

- Live Pricing Index: [https://aivideowatch.com](https://aivideowatch.com)
- Public JSON APIs:
  - `https://aivideowatch.com/api/v1/pricing.json`
  - `https://aivideowatch.com/api/v1/models.json`
- API Docs & OpenAPI Spec: [https://aivideowatch.com/api-docs](https://aivideowatch.com/api-docs)
- Anti-Deception Methodology: [https://aivideowatch.com/methodology](https://aivideowatch.com/methodology)
- GitHub: [https://github.com/watchingyourback1/ai-video-pricing-index](https://github.com/watchingyourback1/ai-video-pricing-index)

Maintained by **AIVideoWatch** (`watchingyourback1` · `data@aivideowatch.com`). Licensed under MIT.