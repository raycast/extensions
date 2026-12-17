# Pyth Prices for Raycast

Install [Raycast for macOS](https://www.raycast.com/) with [widget support](https://developers.raycast.com/widgets/create-your-first-widget). Add a [Pyth Pro API key](https://app.pyth.com/) to follow live prices, search feeds and track daily, weekly and monthly ranges.

You need a [Pyth plan](https://app.pyth.com/products) with API access. Prices stream live on **Elite**, **Starter** and **Pro**, and refresh every three seconds on **Premium**. Free and Plus don’t include live API prices, so the extension asks you to upgrade.

## Get started

1. Open **Manage Widgets** in Raycast and add **Pyth Prices**.
2. Press Enter on **Set Up Extension** and paste your [Pyth Pro API key](https://app.pyth.com/) into the password field. The default watchlist shows BTC/USD and ETH/USD.
3. Open **Manage Pyth Watchlists**. Press Enter to edit the active list or ⌘ N to create one. Pick up to 12 feeds in display order. Changes save automatically once the list has a name and at least one feed. Editing the list shown in the widget updates the widget too. A new list shows in the widget right away.
4. Select the widget and press ⌘ K and choose **Chart Timeframe** to switch between **1m**, **5m**, **1h** and **24h**. Raycast remembers one selection across watchlists. The same menu lets you switch lists, reconnect or edit the key. Click a chart to open that feed’s details in **View Live Prices**.
5. Run **View Live Prices** to see your active watchlist in the full Raycast window. Search by symbol to stream up to 12 matching feeds available to your key. Clear the search to return to your watchlist. Press Enter to toggle details, including the last update, observed high and low, channel and feed ID. Press ⌘ K to open the selected feed in Pyth Terminal.
6. Run **Open Pyth Settings** to change your API key.

The widget tries real-time updates first, then 50 ms, 200 ms and 1 s for feeds the previous channel rejected. Hover over a price to see its channel. Charts update up to ten times per second and label each symbol with the selected timeframe. The percentage compares the latest price with the first point shown. When the start of the selected window is missing, **Partial** replaces the percentage. Prices over five seconds old show **Stale**. A delayed subscription shows **Timed out** and can still recover. Feeds beyond your key’s concurrent feed limit show **Feed limit** while the others stay live. If the key has no streaming connection, because the plan has none or other apps are using them all, prices refresh every three seconds instead and the channel reads **Every 3s**. Choose **Reconnect** to try streaming again, or **Upgrade for Live Streaming** to compare plans. **Upgrade to see live prices** means the plan has no live prices at all.

If saved watchlists cannot be parsed, open **Manage Pyth Watchlists**, press ⌘ K and choose **Reset Watchlists**. Confirm only if you want to replace the unreadable lists with the default BTC and ETH list.

[Raycast stops hidden widgets](https://developers.raycast.com/widgets/lifecycle) after a short grace period. The 1m and 5m charts start with one-second samples. The 1h and 24h charts start with split-adjusted candle opens at one-minute and five-minute intervals respectively. All windows continue with live prices. **View Live Prices** keeps its one-minute change and separate high/low ranges. If history is unavailable, the chart fills from live ticks. The 1m high and low reflect the samples shown in the chart.

The details pane shows the high first and low second for the last 24 hours (1d), seven days (7d) and one calendar month (1M). The selected feed uses split-adjusted five-minute candles starting within each window, so the oldest partial candle is excluded. History refreshes every minute and recent chart samples update the extremes between refreshes. A window without candle data shows **Unavailable**. **Ranges stale** means the last refresh failed and the previous ranges remain visible. Watchlists persist in Raycast local storage.

## License

The extension’s own code is covered by the [MIT License](LICENSE). The Pyth SDK, dependencies and brand assets retain their own terms.
