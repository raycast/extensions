# Raycast Arcade Changelog

## [Game Widgets] - {PR_MERGE_DATE}

- Add **Flappy**, **Snake**, **Tetris** and **Pac-Man** widgets, playable in root search: the card is the game, steered with ⌥ and the arrow keys, and Enter flaps, drops, pauses or restarts. Best scores are kept. Requires `@raycast/api` 2.16.0.

## [Fix Dino Crash] - 2026-12-03

- Fix Chrome Dino crashing at around 1,000 points: at high speed the last cactus could scroll off and be removed before the next one spawned ([#27470](https://github.com/raycast/extensions/issues/27470))

## [Fix Wordle Tiles and Statistics] - 2026-11-26

- Center the letters in the Wordle tiles, which sat at the bottom of their boxes ([#33932](https://github.com/raycast/extensions/issues/33932))
- Show the guess distribution chart in Wordle Statistics, which was blank because its SVG had no `xmlns` namespace

## [Fix 2048 Board] - 2026-10-13

- Fix the 2048 board not showing: the SVG was missing its `xmlns` namespace and had invalid `##` colours, so only stray text was rendered ([#30885](https://github.com/raycast/extensions/issues/30885))

## [Snake and 2048 Update] - 2023-08-13

✨ It's update time! Get ready for new features, new games, fixes, and more...

### Game Search

Don't want to have all of the games cluttering your Raycast? Introducing Game Search, a centralized place to access all your games. Read a bit about the game, see highlights, and more!

Games are still available as commands, so you can pick and choose by disabiling them in Raycast Settings.

### New Games

- 🔢 **2048**: The number merging game you just can't miss! The beautiful design is nearly identical to the original, and you're sure to have a blast with this one.

- 🐍 **Snake**: Have fun navigating your snake through a board to grab apples! Try not to hit the walls or your own tail, though!

### New Features

- 🎨 **Game Icons**: Each game now has its unique icon... huge thank-you to Krishna AR on Slack for designing the original icons!
- 🟩 **Wordle**: Grab your dictionary, because Wordle just got better. By an Unlimited amount! Play Wordle infinitely in the new mode, and check statistics on both modes with the new Statistics tab!

### Improvements and Fixes

- **Actions Icons, Action Icons Everywhere!**: Now, every Action has an Icon too!
- **Dino Crash**: Holding down enter in the Chrome Dinosaur game causes it to crash... and even freeze your Mac. Now its fixed! Thanks to Danylo Zalizchuk on Slack for reporting this issue!

We hope you enjoy this new update, and have fun in the Arcade!

## [Raycast Arcade Grand Opening] - 2023-08-08

🕹️ Raycast Arcade is officially in business!

Bundled with 3 fun and completely free games, Raycast Arcade is sure to be a must-have extension.

### 🧩 Tetris

The classic block-stacking game is back for its Raycast debut! Clear rows with the WASD keys, and get points!

### 🦖 Chrome Dinosaur game

Want to play the Chrome Dinosaur game without opening a browser? We got you. Jump over cacti and gain points in this fast-paced endless runner game.

### 🟩 Daily Wordle

Challenge your vocabulary and logic with Wordle in Raycast. With nearly the exact same word-guessing interface, it's a familiar experience. It even syncs to the New York Times daily puzzles, so you can keep up-to-date with your friends.
