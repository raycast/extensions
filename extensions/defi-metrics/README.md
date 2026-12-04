# DeFi Metrics

Read DeFi numbers and crypto prices without leaving Raycast.

## Commands

| Command | What it shows |
| --- | --- |
| **Search DeFi Protocols** | Every protocol DefiLlama tracks (6,000+ with a reported TVL), sorted by total value locked. Search by name, category or chain, and filter to weekly gainers or losers. Each row carries the protocol's logo, TVL, 7-day change and chain count. |
| **Top Chains** | Chains ranked by total value locked, with each chain's share of all DeFi TVL and its logo. |
| **Protocol Fees & Revenue** | Protocols ranked by fees over the last 24 hours, with 7-day fees and weekly change — the fastest way to see which protocols actually earn. |
| **Live Prices** | Spot prices for the top 250 coins, with 24-hour change, market cap and volume. Refreshes every 20 seconds while the window is open. |

Pressing `↵` on any row opens an in-app detail view; `⌘ O` (or `Ctrl O` on Windows) opens
the source page instead.

## Data sources

- **DefiLlama** (`api.llama.fi`) for TVL, chains and fees. Public, keyless.
- **CoinGecko** (`api.coingecko.com`) for spot prices and 24-hour changes. Public, keyless.
- Logos come from DefiLlama's icon CDN (`icons.llamao.fi`) and CoinGecko's image URLs.

No account, API key or configuration is required.

## Freshness

| Data | Refresh cadence |
| --- | --- |
| TVL, chains, fees | DefiLlama republishes hourly, so that is the freshest available |
| Spot prices | CoinGecko, polled every 20 seconds while the command is open |

Responses are cached on disk for 15 minutes (prices: 15 seconds) to keep the lists instant
and to stay well inside the free rate limits. Press `⌘ R` / `Ctrl R` to force a refetch at
any time, or use the **Refresh** action.

## Privacy

Nothing is collected, stored remotely, or sent anywhere except the requests to the data
sources above. There is no analytics, no telemetry and no account.

## Notes

- TVL is DefiLlama's own measure (value deposited, not market cap) and excludes
  double-counted liquidity where DefiLlama does.
- Protocols with no reported TVL or no slug are not listed, which is why the total is
  smaller than the raw API payload.
- This is an unofficial client. Data belongs to DefiLlama and CoinGecko respectively.
