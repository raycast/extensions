# Currency Converter

A Raycast widget that keeps a live conversion between any two currencies or crypto tokens at the top of Root Search, so you see the rate every time you open Raycast without typing a query.

Unlike a one-off calculator lookup, the widget refreshes in the background, works with about 660 fiat currencies and crypto tokens (EUR, KRW, BTC, ETH, SOL…), and copies the result in one click.

## Setup

Add **Currency Converter** in Manage Widgets, then open **Configure Widget** and fill in:

| Setting | Example             | Notes                          |
| ------- | ------------------- | ------------------------------ |
| Amount  | `1`, `250.5`, `1,5` | Decimal comma or dot both work |
| From    | `EUR`, `USD`, `BTC` | Currency or token code         |
| To      | `KRW`, `JPY`, `ETH` | Currency or token code         |

If a field is empty or a code isn't recognized, the card says **Not set up correctly** and names the problem.

## Actions

- **Copy Result** copies the value as shown, e.g. `₩1.423`
- **Copy Number** copies just the number, e.g. `1423`
- **Refresh** fetches the latest rate

## Rates

Rates come from the [Coinbase exchange rates API](https://docs.cdp.coinbase.com/coinbase-app/docs/api-exchange-rates) (live, fiat and crypto), with [fawazahmed0/exchange-api](https://github.com/fawazahmed0/exchange-api) (updated daily) as a fallback for codes Coinbase doesn't list. Neither needs an API key. The widget refreshes every 15 minutes.
