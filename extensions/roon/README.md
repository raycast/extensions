# Roon for Raycast

**English** | [한국어](README.ko.md)

Control [Roon](https://roon.app) from Raycast. Find and play music, use Quicklinks and Raycast AI, manage the queue, volume and zones, and see what is playing in a widget or the menu bar.

You need a Roon Server on the same network. Roon is a paid service with a free trial ([pricing](https://roon.app/en/pricing)).

This is an unofficial extension, not affiliated with or endorsed by Roon Labs. Roon is a trademark of Roon Labs LLC.

![Now Playing showing a cover card with title, movement, artist and album on the left, and progress, zone, volume and next tracks on the right](media/now-playing.png)

- Ask [Raycast AI](#raycast-ai) for music in your own words, and pick among matching recordings from their covers.
- [Search and browse](#search-and-browse) your library, streaming services, playlists and live radio as a list or large covers.
- Play an album, playlist or station with one hotkey or alias using [Quicklinks](#quicklinks).
- Keep playback in the right room and move music between [zones](#zones).
- Follow long classical titles and control playback from [Now Playing, the queue, the menu bar and the widget](#now-playing-queue-menu-bar-and-widget).
- Control playback, seek, shuffle, repeat and volume directly with single [commands](#commands).

## First run: connect to Roon

You need macOS, a Raycast version with widget support (tested on 2.18.1) and a Roon Server on the same network. A paid Raycast plan is needed only for [Raycast AI](#raycast-ai).

After installing, authorize the extension once so it can control your Roon Server.

1. Run `Connect to Roon` in Raycast. A `Waiting for Roon` message appears and waits for 3 minutes.
2. In Roon, open **Settings (gear icon) > Extensions**.
3. Under **Discovered Roon extensions**, click **Enable** next to `Raycast`.

   ![The Extensions page in Roon settings with an Enable button next to Raycast](media/roon-enable.png)

4. When Raycast shows `Connected to Roon`, setup is done.
5. Optional: open `Manage Widgets` in Raycast, add Roon's `Now Playing` widget and make it as wide as it goes.

Raycast stops a widget a few seconds after it closes, so `Connect to Roon` runs as a separate command while you switch to Roon. The authorization token is saved in Raycast's LocalStorage, and you can revoke access anytime under **Authorizations > View** on the same Roon settings page.

### If Raycast is not listed

- `No extensions discovered` means `Connect to Roon` is not running. Run it again and check Roon.
- The Mac running Raycast and the Roon Server must be on the same network.

## Raycast AI

Only this section requires a paid Raycast plan. Everything else in this extension works without one. Mention `@roon` in Raycast AI and ask in your own words:

```text
@roon play Mahler 2 conducted by Bernstein in the living room
@roon play my Jazz playlist
@roon what is playing?
@roon turn it down a bit
```

> If Raycast's `AI > Permissions` setting is `Auto`, music can start without asking first. Choose `Ask` if you want to confirm before playback starts.

### What opens on the screen

![Three recordings of Mahler's Symphony No. 2 side by side, each with a large cover, number, title and artists](media/choose.png)

- When music starts, `Now Playing` opens to show what is playing. Press `Enter` to pause, or `⌘K` for all controls.
- When several recordings fit, nothing plays yet. A screen opens with their covers side by side. Pick one with the arrow keys and press `Enter`, or press `⌘⇧N` to play next, `⌘⇧A` to add to the queue and `⌘⇧R` to start radio. If you do not mind which one, say "any recording".
- Those screens belong to `Now Playing` and `Search Roon`. If you turn either command off, Raycast AI gives the same information in text instead.

### What you can ask for

- Ask the AI to find and play music, pause, skip, report what is playing or change the volume of a zone or of one room in a group.
- The AI cannot add to the queue, move music to another zone or change playlists.

### When it asks or plays nothing

- Only music found in Roon plays, and only in the zone named. If the recording or zone is gone by then, nothing plays.
- The AI is told to ask when nothing fits or when it is not clear which room you mean.
- If the zone is muted, both the screen and the answer say so.

## Search and browse

Use `Search Roon` to search your library and streaming services, `Browse Library` to browse albums, artists, genres and composers, `Play Playlist` for your playlists and `Play Live Radio` for your stations.

![Search results for Beethoven grouped by artists, albums, composers, tracks and works, with the target zone shown next to the search field](media/search.png)

| Albums as covers | An artist's albums |
|---|---|
| ![Beethoven albums shown as large covers, five in a row, with the zone dropdown at the top right](media/albums.png) | ![Albums by Alice Sara Ott shown as large covers, five in a row, with Play Artist first](media/artist.png) |

- Press `Enter` to open an artist or album, or to play a track. Press `⌘K` for more actions.
- Press `⌘⇧G` in any album list to switch between the default list and large covers, five in a row. All album lists keep this choice.
- The zone where music will play, and whether it is muted, appears next to the search field. Press `⌘P` there to change the zone for all commands, just like `Select Zone`.
- For albums and tracks, `⌘⇧N` plays next, `⌘⇧A` adds to the queue and `⌘⇧R` starts radio.
- `Play Now` on an artist with only one album in your library plays that album from the beginning. On an artist with several albums or on a composer, `Play Now` shuffles their music because Roon offers no plain play there.
- Press `⌘⇧L` on an album, one of your playlists or a station to create a [Quicklink](#quicklinks).

## Quicklinks

A Quicklink plays an album, one of your playlists or a station with one hotkey or alias, without opening a list.

1. Select an album, playlist or station in `Search Roon`, `Browse Library`, `Play Playlist` or `Play Live Radio` and press `⌘⇧L`, or choose `Create Quicklink` under `⌘K`.
2. If you have several zones, choose a fixed zone such as `Living Room`, or `Current Zone` to follow the same zone as other commands.
3. Raycast opens its form with the fields filled in. Save it, and the Quicklink appears in Raycast search.
4. To add a hotkey or alias, select the Quicklink in Raycast search, press `⌘K` and choose `Set Hotkey` or `Set Alias` under `Configure Command`.

What to know:

- All Quicklinks run through `Play Quicklink`. If you turn `Play Quicklink` off in Raycast settings, your Quicklinks stop working.
- If the music is no longer in Roon, nothing plays and a message says so. Nothing similar is played instead.
- Albums are matched by title, artist and cover. If Roon only has the album with a different cover, nothing plays because it may be another recording. Create the Quicklink again to use that one.
- Two playlists or stations with the same name cannot be told apart, so neither plays. Rename one of them in Roon. In search results, only albums have `Create Quicklink`, because a playlist there may not be yours.
- If a Quicklink's fixed zone is unavailable, nothing plays and no other zone takes its place. If that zone is part of a group, the whole group plays.
- Pressing another Quicklink while the first is still searching plays only the last one. Running a Quicklink does not change the zone chosen in `Select Zone`.

## Zones

![Select Zone showing Automatic and four zones with their current track, playback state and volume](media/zones.png)

- By default (`Automatic`), commands and the widget stay with the zone you used last, so pausing and resuming stay in the same room.
- They move to another zone when music starts there while your zone is not playing. A zone that was already playing takes over after an hour.
- If your zone is gone or none has been used yet, commands use a playing zone. If nothing is playing and it is not clear which zone you mean, they ask you to choose one instead of starting music in the wrong room.
- Choosing a zone in `Select Zone` or with `⌘P` next to the search field locks all commands to that zone until you choose `Automatic` again. If a chosen zone is missing, nothing falls back to another zone, so you cannot control music in another room by mistake.
- Grouping, ungrouping or renaming a zone in Roon keeps your choice. `Select Zone` also moves playing music to another zone.

## Now Playing, queue, menu bar and widget

`Now Playing` shows the cover, full classical title, movement, artists and album next to the progress bar, zone, volume and upcoming tracks. All playback controls are under `⌘K`. When Roon queues a multi-movement classical work as one item, `Now Playing` shows what comes `After This Work`, because Roon does not report which movements remain.

| Show Queue | Menu Bar Player |
|---|---|
| ![Show Queue showing the current track, upcoming tracks with covers and lengths, and total remaining time](media/queue.png) | ![Menu Bar Player with playback, volume, zone controls and the Up Next submenu open](media/menu-bar.png) |

- `Show Queue` lists up to 100 queued tracks and lets you play from any of them. When the whole queue fits and every track has a length, it also shows how long the rest takes.
- `Menu Bar Player` shows the current track in the menu bar with playback, volume, zone and the next 10 queued tracks. You can turn off the title in the command settings to show only the icon.

### Widget

The widget is built for long classical titles and artists. It leaves out cover art and a progress bar so text uses the full card width.

![The Roon widget under the Raycast search bar showing the play icon, work title, movement, artists and album](media/widget.png)

| Line | Content |
|---|---|
| 1 | Play or pause icon, work or track title, and the movement in gray |
| 2 | Artists (performers, orchestra, composer) in gray |
| 3 | Album in gray |

| Control | How |
|---|---|
| Play or pause | Click the card or press `Enter` |
| Previous track | `⌥←` |
| Next track | `⌥→` |

- Text wider than the card ends with `…`. Titles that repeat the work name (`Work: Composer: Work: Movement`) are shortened to the work and movement so the movement stays visible.
- The widget follows track changes and refreshes every minute while Raycast is closed.
- If the connection drops, the last track stays for up to 5 minutes with a disconnected icon, then changes to `Not connected to Roon`. When nothing plays, it shows `Nothing playing`.

## Commands

![Roon commands in Raycast root search with an inline level field next to Set Volume](media/commands.png)

| Command | What it does |
|---|---|
| `Now Playing` | Cover, full title, artists, album, progress, next tracks and all controls under `⌘K` |
| `Search Roon` | Search your library and streaming services and play results |
| `Browse Library` | Browse albums, artists, genres, composers and streaming services |
| `Play Playlist` | Find and play one of your playlists |
| `Play Live Radio` | Play one of your live radio stations |
| `Play Quicklink` | Runs your [Quicklinks](#quicklinks). Keep this command turned on |
| `Show Queue` | View up to 100 queued tracks and play from any of them |
| `Select Zone` | Choose the active zone or move music to another zone |
| `Menu Bar Player` | Current track and controls in the menu bar |
| `Toggle Play or Pause`, `Next Track`, `Previous Track` | Playback controls |
| `Rewind`, `Fast Forward` | Seek back or forward by 15 seconds |
| `Toggle Shuffle`, `Toggle Repeat` | Shuffle on or off. Repeat switches between off, queue and track |
| `Increase Volume`, `Decrease Volume`, `Toggle Mute`, `Set Volume` | Volume of all outputs in the zone |
| `Connect to Roon` | Authorize this extension in Roon once |

Volume notes:

- `Set Volume` uses the scale Roon shows for the zone, such as 0 to 100 or decibels.
- Volume commands do not work on zones with a fixed volume.
- Some outputs only support volume up and down. `Toggle Mute` skips them, and `Set Volume` does not work in a zone that has one.
- In a group whose outputs use different scales, such as 0 to 100 and decibels, `Set Volume` changes nothing because the same number can be silence on one and full volume on the other. `Increase Volume` and `Decrease Volume` still work there.

## Limitations

- Raycast widgets use fixed templates, so font, line count and icon size cannot be changed.
- The widget template with large cover art limits text to 40% of the card width, so it is not used.
- Favorites, ratings and adding tracks to playlists are not available because the Roon APIs used here do not offer them.
- The widget does not show the next track, because Roon can report a multi-movement work as one queue item and hide the next movement.
