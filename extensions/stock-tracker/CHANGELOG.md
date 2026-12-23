# Stock Tracker Changelog

## [Fix] - {PR_MERGE_DATE}

- Fix the post-market change and change % to show the full move since the previous close, rather than only the after-hours move
- Fall back to regular market values when pre/post-market prices are unavailable, instead of showing `—`

## [Stocks Widgets] - {PR_MERGE_DATE}

- Add **Stocks: List** and **Stocks: Chart** widgets. They show live quotes and intraday charts for up to 12 of your favorites from **View Stocks**, in the order you saved them.

## [Menu Bar Stocks] - 2026-07-23

- Add a new Menu Bar Stocks command that shows live prices for selected stocks in the macOS menu bar, refreshing every minute
- Add "Add to Menu Bar" / "Remove from Menu Bar" actions (⌘⇧M) to stock list items, with a pin accessory showing which stocks are in the menu bar

## [Fix] - 2026-06-11
- Assets denominated in pence are now displayed properly, rather than being taken at face value for pounds.

## [Improvements] - 2026-04-30

- Show a sunrise/moon icon on rows with pre/post-market prices
- Show a ★ next to the symbol in search results when it is already in Favorites
- Show the last-updated timestamp next to the Favorites / Search Results section header
- Fix "Move Down in Favorites" being a no-op for the last item, and guard against missing symbols
- Fix prices of `0` rendering as `—`; correctly scale negative values with k/M/B/T suffixes
- Refresh Yahoo Finance cookie/crumb proactively after 12h instead of waiting for a request to fail
- Only refresh cookie/crumb on 401/403 (previously refreshed on any 4xx/5xx)
- Fix `Set-Cookie` parsing under native `fetch` and thread `AbortSignal` through cookie/crumb fetches
- Cancel in-flight requests when the view closes
- Recover gracefully from corrupted local-storage values
- Switch to native `fetch` (removes the `punycode` deprecation warning) and update `@raycast/api`, TypeScript, ESLint, and other dependencies

## [Fix] - 2025-05-27

- Fixed the integration with the Yahoo Finance API by changing a header value and by making it update the cookie and crumb, if it encounters an error >= 400

## [Fix] - 2025-05-26

- Fixed the integration with the Yahoo Finance API by changing a header value

## [Fix] - 2025-01-27

- Fix the integration with the Yahoo Finance API by adding a browser header

## [Fix] - 2023-06-03

- Fix the integration with the Yahoo Finance API by providing a cookie

## [Fix] - 2023-05-12

- Changed the Yahoo Finance API URL endpoint

## [Initial Version] - 2023-03-18
