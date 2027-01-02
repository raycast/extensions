# SetRadio for Raycast

DJ sets from YouTube's Up Next, audio only, always cached. This extension is the remote control for the
[SetRadio](https://github.com/pascalwhoop/setradio) menu-bar app.

## Setup

1. Install SetRadio: `brew install --cask pascalwhoop/tap/setradio` (if Homebrew calls the tap untrusted: `brew trust pascalwhoop/tap`, then install again)
2. Start it once (it lives in the menu bar).
3. Open **SetRadio** in Raycast.

The extension calls the `setradio` CLI. It looks in `/opt/homebrew/bin`, `/usr/local/bin` and `~/.local/bin`.
If yours is elsewhere, set **setradio CLI Path** in the extension preferences.

## Commands

| Command | What it does |
|---|---|
| **SetRadio** | Now Playing, Up Next and Recently Played. ⌘Y shows details and the quality rules for the selected set. |
| **Search Sets** | Search YouTube for DJ sets. ⏎ play next, ⌘⏎ play now, ⌥⏎ steer the station. |
| **Toggle Play/Pause** | Play or pause. |
| **Skip** | Next set. |
| **Save This Song** | Save the song playing now to your library. |
| **Songs** | Songs you heard and saved, with Beatport, Bandcamp and Apple Music links. |
| **Love Current Set** | Make the current set a strong seed. |
| **Not for Me** | Ban the current set and skip it. |
| **Jump Forward / Back 5 Minutes** | Seek in the current set. |
| **Play Copied Link Next** | Play the YouTube set in the clipboard after the current one. |
| **Steer from Copied Link** | Steer with the YouTube set or playlist in the clipboard. |

Give the no-view commands a hotkey in Raycast settings. For example ⌃⌥Space for play/pause, ⌃⌥→ for skip and ⌃⌥L for love.

## Widgets

Add them with **Manage Widgets** in Raycast (needs Raycast with widget support, API 2.16+).

- **SetRadio Now Playing**: artwork, title, channel, hours cached and live progress. Play/Pause and Skip Forward in its actions.
- **SetRadio Queue**: the next 12 sets, with durations and hours cached. Enter on a set plays it now.

Widgets never start SetRadio by themselves. If the app isn't running, the card says so and Enter starts it.

## Keys in the SetRadio view

| Key | Action |
|---|---|
| ⏎ | Play/Pause (Now Playing), Play Now (Up Next), Play Next (Recently Played) |
| ⌘→ | Skip |
| ⌘⇧→ / ⌘⇧← | Jump forward / back 5 minutes |
| ⌘L | Love |
| ⌘⌫ | Not for Me (asks first) |
| ⌘⇧↑ | Move to top of the queue |
| ⌃X | Remove from the queue |
| ⌘O / ⌘⇧C | Open on YouTube / copy link |
| ⌘⇧V | Play copied link next |
| ⌘⇧S | Steer from copied link |
| ⌘⇧R | Refill cache |
| ⌘Y | Show/hide details |
| ⌘⇧, | Open config |
| ⌘⇧L | Show log |
