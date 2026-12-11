# Ratecast - Crypto and Currency Rates

Track live **cryptocurrency** and **fiat currency** rates directly in Raycast Root Search with native widgets.

## Features

- **Rates: List** widget — Live prices and 24h percentage changes for up to 12 currencies in your watchlist, styled with Raycast's native row layout.
- **Rates: Charts** widget — Side-by-side 24h or 7d sparkline charts with color-coded movement and native Raycast paging (`⌘ ⇧ ↑` / `⌘ ⇧ ↓`).
- **Manage Watchlist** command — Starts ready with **Bitcoin (BTC)** and **Ethereum (ETH)**. Search and add any cryptocurrency from CoinGecko or any world fiat pair (such as `USD/BRL`, `EUR/USD`, `GBP/USD`, `USD/JPY`), reorder items, and copy prices with a keystroke.
- **Zero API key required** — Works out of the box on macOS and Windows.

## Widgets

1. Open Raycast and run **Manage Widgets**.
2. Add **Rates: List**, **Rates: Charts**, or both.
3. Resize or reorder them in your Root Search widget row (`⌘ +` / `⌘ -`).

## Configuration

Switch your **Conversion Currency** and **Default Provider** anytime right from a widget (`⌘ K`), from **Manage Watchlist**, or in Raycast Extension Preferences:

- **Base Currency** — Convert crypto rates to any world fiat currency (`USD`, `BRL`, `EUR`, `GBP`, `JPY`, and 65+ more) or crypto unit (`BTC`, `ETH`, `SATS`).
- **Chart Range** — Switch between `24 Hours` and `7 Days` in the **Rates: Charts** widget.
- **Open Crypto In** — Choose your default click destination for cryptocurrencies (also switchable via **Default Crypto Provider** in the widget or watchlist action menu): **CoinGecko**, **TradingView**, **CoinMarketCap**, **Binance**, **Google Finance**, **Yahoo Finance**, or **Coinbase**.
- **Open Fiat In** — Choose your default click destination for fiat pairs (also switchable via **Default Fiat Provider** in the widget or watchlist action menu): **Yahoo Finance**, **Google Finance**, **TradingView**, **Wise**, or **XE**.

## Data Sources

Cryptocurrency search and fallback market data are **Powered by [CoinGecko](https://www.coingecko.com/en/api)**.

Ratecast automatically falls back across free, no-API-key public sources with shared short-TTL caching so widgets stay responsive without hitting rate limits:

- **Cryptocurrencies:** Binance Public Market Data → Yahoo Finance → [CoinGecko](https://www.coingecko.com/en/api) → Coinbase → open-source Currency API CDN
- **Fiat Currencies:** Yahoo Finance FX → Frankfurter (ECB) → open-source Currency API CDN

## License

MIT
