<p align="center">
  <img src="media/logo.png" alt="Scapecast for RuneScape logo: a blue partyhat" width="128">
</p>

<h1 align="center">Scapecast for RuneScape</h1>

<p align="center">
  <a href="https://www.raycast.com/jakebrehm/scapecast"><img src="https://img.shields.io/raycast/dt/jakebrehm/scapecast?style=for-the-badge&color=1D26F8" alt="Raycast Store downloads"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-1D26F8?style=for-the-badge" alt="Platforms: macOS and Windows">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/jakebrehm/scapecast?style=for-the-badge&color=1D26F8" alt="License"></a>
</p>

Check Old School RuneScape Grand Exchange prices, look up player stats, and search the wiki from Raycast, with widgets and AI tools.

![Search Grand Exchange showing favorite items as a grid of pixel-art sprites with their prices](media/grand-exchange.png)

## Commands

- **Search Grand Exchange**: every tradeable item in a grid of sprites. Browse by most traded, most valuable, or best alchs, or search by name. Each item opens a profile with live buy and sell prices, the margin after tax, price changes over time, trading volume, the buy limit, and alch values. Pin your favorite items to the top with the Pin action (⌘. on macOS).
- **Search Wiki**: search the full text of the OSRS Wiki, with a preview of each article.
- **Look up Player**: a player's skills, bosses, and activities, with XP gained this week. Save players you check often; recently viewed players are listed too.

Search Grand Exchange starts with any short text you have selected in another app, so you can select an item name and open the command to look it up.

## Widgets

- **Item Price**: the price of one or more items (comma-separated in the widget's settings), as icons or a chart.
- **My Account**: your total level, XP and boss kills this week, collection log count, combat level, and most-trained skill.

![The Item Price widget charting two items next to the My Account widget, above Raycast's root search](media/widgets.png)

## Raycast AI

Mention `@scapecast` in Raycast AI to ask things like:

- "What's a twisted bow worth right now?"
- "Is it profitable to high alch rune platebodies?"
- "How much XP did I gain this week?"
- "How do I get to Zanaris?"

## Setup

Set **Your Username** in the extension's settings. Look up Player then opens your stats straight away, the My Account widget shows your account, and Raycast AI knows who "I" am.

Player stats come from [Wise Old Man](https://wiseoldman.net). If a player isn't tracked there yet, Look up Player offers to start tracking them. Stats only refresh from the official hiscores when you choose **Update from Hiscores** (⌘U on macOS, Ctrl+U on Windows); Scapecast never asks Wise Old Man to update on its own.

## Credits

- Prices come from the [OSRS Wiki's real-time prices API](https://prices.runescape.wiki), and articles and item images from the [Old School RuneScape Wiki](https://oldschool.runescape.wiki).
- Player data comes from the [Wise Old Man API](https://docs.wiseoldman.net). Boss and activity icons are from [Wise Old Man](https://github.com/wise-old-man/wise-old-man), used under the MIT License.
- Responses are cached so these free services aren't asked for the same data more than needed.

Old School RuneScape and RuneScape are trademarks of Jagex Ltd. Scapecast is not affiliated with or endorsed by Jagex.
