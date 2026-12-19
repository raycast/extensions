# NEPSE Widgets

Live Nepal Stock Exchange (NEPSE) data as widgets in Raycast's Root Search.

## Widgets

| Widget | Shows |
| --- | --- |
| **NEPSE Index** | NEPSE index value, % change, market open/closed, and a line of today's readings |
| **NEPSE Market Summary** | Turnover, advances vs. declines, traded shares, transactions and scrips traded |
| **NEPSE Top Movers** | Top gainers, top losers or top turnover (choose in **Configure Widget**) |
| **NEPSE Sub-Indices** | Sector sub-indices sorted by the biggest move |

## Setup

No account or API key is needed. Run **Manage Widgets** in Raycast and add the NEPSE widgets you want.

To switch **NEPSE Top Movers** between gainers, losers and turnover, select the card, open the action panel and choose
**Configure Widget**.

## Data

Prices come from public pages on [ShareSansar](https://www.sharesansar.com/live-trading) (index, sub-indices, stock
prices and market summary) and [Merolagani](https://merolagani.com/LatestMarket.aspx) (top gainers, losers and
turnover). Cards refresh every minute while they're on screen. NEPSE trades Sunday to Thursday, 11:00 to 15:00 Nepal
time. Outside those hours the widgets show the last close.

The NEPSE Index chart is built from readings the widget records during the day. It starts as a line from the previous
close to the current value and fills in while the market is open.

This extension isn't affiliated with Nepal Stock Exchange, ShareSansar or Merolagani.
