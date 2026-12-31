# Scapecast Changelog

## [Windows Support] - {PR_MERGE_DATE}

- Scapecast now runs on Windows.
- Reload in the widgets now fetches fresh data instead of returning cached results.
- Refresh Prices now confirms with a toast, or shows the error if the refresh fails.
- Player profiles say when this week's gains couldn't be loaded, instead of showing no changes.
- Wiki errors are no longer cached as empty results.
- Search Wiki only starts with your selected text if you turn on Selected Text in its settings, since the search is sent to the wiki.
- After a failed request, Look up Player's error screen offers Reload as the primary action instead of Update from Hiscores.
- Players and prices are re-checked when you return to them, so expired data is refreshed.

## [Initial Version] - 2026-12-28

- **Search Grand Exchange**: browse and search every tradeable item in a grid of pixel-art sprites, with live prices, margins, price history, alch values and favorites.
- **Search Wiki**: full-text search of the Old School RuneScape Wiki with article previews.
- **Look up Player**: a player's skills, bosses and activities from Wise Old Man, with this week's gains, saved and recent players, and profile pages for every skill, boss and activity.
- **Item Price** widget: track the price of one or more items.
- **My Account** widget: your total level, this week's XP and boss kills, collection log count and more.
- **Raycast AI tools**: ask about item prices, player stats and anything on the wiki with `@scapecast`.
