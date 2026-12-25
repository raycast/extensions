# Stock Calculator

Calculate math expressions with live stock prices. Use `$TICKER` to substitute any stock's current price into your calculation.

## Examples

| Expression | What it does |
|---|---|
| `100*$AMZN` | Value of 100 shares of Amazon |
| `10*$AAPL + 5*$GOOG` | Total value of a multi-stock position |
| `$TSLA - $RIVN` | Price difference between two stocks |
| `($MSFT + $AAPL + $GOOG) / 3` | Average price across three stocks |
| `50000 / $NVDA` | How many shares of NVIDIA you can buy |
| `$AMZN / $AAPL` | Price ratio between two stocks |
| `250 * ($AAPL - 150)` | Profit on 250 shares bought at $150 |
| `50k / $NVDA` | How many shares you can buy with $50k |
| `$AAPL * 2.5%` | 2.5% of Apple's price |
| `1.2m / $AMZN` | Use `k` for thousands, `m` for millions |
| `$BRK.B * 10` | Works with dot-separated tickers t oo |

## How It Works

Type any math expression in the search bar. Prefix stock tickers with `$` and they'll be replaced with live prices from Yahoo Finance. Results update as you type.

Supports `+`, `-`, `*`, `/`, parentheses `()`, shorthand multipliers (`50k`, `1.2m`), and percentages (`2.5%`) — anything you'd type into a regular calculator, plus live stock prices.

Press Enter to copy the result. Use `Cmd+Shift+C` to copy just the number.
