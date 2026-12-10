# Stock Tracker

View stock market data in Raycast. Search for individual stocks by name or ticker symbol, and keep track of your portfolio by adding stocks to your list of favorites.

Uses the public Yahoo Finance API, so no authentication or API keys are required.

## Widgets

- **Stocks: List** shows the price and today's change for each favorite. Click a stock to open it on Yahoo Finance.
- **Stocks: Chart** shows today's price chart for each favorite, with its price and change.

Both widgets show up to 12 favorites, in the order you saved them, and refresh every minute. To choose what they show, open **View Stocks** and use **Add to Favorites** on a stock, then **Move Up in Favorites** and **Move Down in Favorites** to change the order. If a refresh fails, the last prices stay on the card with a warning icon that says when they're from.
