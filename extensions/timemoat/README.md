# TimeMoat for Raycast

Search live supply-chain anomalies, longitudinal market & cloud prices, and SHA-256 verified OEM warranty PDF cliffs directly from Raycast on **macOS** and **Windows**.

Zero API keys, zero accounts, and 100% open read-only public data from [TimeMoat](https://github.com/bearcatty/timemoat).

## Commands

1. **Search Supply-Chain Anomalies**
   - Monitor live daily diffs and security audits across 15 developer and AI registries (OpenRouter AI Model Rates, Enterprise AI Rates, GPU NeoCloud Index, Homebrew macOS Casks, HuggingFace Models, Official MCP Server Registry, WordPress Plugins, Firefox Extensions, Chrome Extensions, OSS License Radar, Open VSX, JetBrains Marketplace, Grafana Plugins, NuGet, and Atlassian Marketplace).
   - Filter by radar, inspect SHA-256 hashes and UTC windows, copy Markdown proof snippets, or open the official registry link.

2. **Search Market & Cloud Prices**
   - Search 2,750+ tracked pricing records across US/JP/EU heavy machinery, LiFePO4 cells, cloud/telco rates, prosumer hardware, and expedition travel, plus live flagship summaries for **CloudMarketDB**, **TourPriceDB**, and **SLALedger**.
   - Filter by track and jump straight to the canonical source page.

3. **Check OEM Warranty Cliffs**
   - Inspect 362 records across 8 official OEM warranty and tariff PDF vaults (home batteries, solar panels, mini-split HVAC, water heaters, Med marinas, Swiss mountain rail, US timber stumpage, and EU boarding schools).
   - View fine-print traps, SHA-256 provenance digests, and open the original OEM PDF directly.

## Data Sources

All commands query TimeMoat's public read-only MCP endpoint at `https://supplyradar.bearcatty.workers.dev/mcp` via JSON-RPC 2.0 (`list_verified_anomalies`, `query_market_prices`, and `query_warranty_cliffs`).

## License

MIT
