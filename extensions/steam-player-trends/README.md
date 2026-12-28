<div align="center">

![Steam Player Trends logo](media/logo.png)

# Steam Player Trends

**See how many people are playing any Steam game right now, and whether that's up or down.**

A [Raycast](https://raycast.com) extension for macOS and Windows.

</div>

![The Pinned Games widget in Raycast, showing live player counts for three games](media/steam-player-trends-1.png)

## Features

- **Live player counts** for any game on the Steam store
- **Trend arrows** that compare each count with its last 48 hours
- **Pinned Games widget** with 3 of your games, refreshed every minute
- **Recent searches** that are remembered for next time
- **Quick links** to a game's SteamDB charts and Steam store page

## Getting started

1. Run **Record Player Counts** once. It then saves the counts of your pinned and recent games every 10 minutes, which the trend arrows need.
2. Open **Steam Player Trends** and search for a game.
3. Choose **Pin to Widget** in the actions menu to add the game to the **Pinned Games** widget.

![Pinned games and recent searches with their player counts and trend arrows](media/steam-player-trends-2.png)

## What the arrows mean

|                         Arrow                          | Meaning                                 |
| :----------------------------------------------------: | :-------------------------------------- |
|         ![Green up arrow](assets/trend-up.svg)         | Above the 48-hour average               |
|        ![Red down arrow](assets/trend-down.svg)        | Below the 48-hour average               |
|          ![Grey dash](assets/trend-same.svg)           | About average, or no readings saved yet |
|   ![Gold arrow up to a line](assets/trend-peak.svg)    | Near or above the 48-hour peak          |
| ![Dark red arrow down to a line](assets/trend-low.svg) | Near or below the 48-hour low           |

Hover over an arrow or a count for the exact numbers. The peak and low arrows need about 2 hours of readings first.

## Your pinned games

Pin as many games as you like, and use **Move Pin Higher** and **Move Pin Lower** to reorder them. The widget shows 3. Pick which ones with the **Order** option in the widget's settings:

- **My Pin Order**: the first 3 in your list
- **Most Players First**: the 3 with the most players right now

![The actions menu of a pinned game](media/steam-player-trends-3.png)

## Development

```sh
npm install
npm run dev
```

## License

[MIT](LICENSE)

Player counts come from Steam's public API. This extension is not affiliated with Valve or SteamDB.
