# Roon for Raycast

**English** | [한국어](README.ko.md)

Control [Roon](https://roon.app) from Raycast: find and play music, manage the queue, volume and zones, and see **what is playing** in a widget or the menu bar.

You need a Roon Server on the same network. Roon is a paid service with a free trial ([pricing](https://roon.app/en/pricing)).

This is an unofficial extension, not affiliated with or endorsed by Roon Labs. Roon is a trademark of Roon Labs LLC.

## Screenshots

![The Roon widget under the Raycast search bar, showing the title, movement, artists and album in full](media/widget.png)

| Now Playing | Its controls under `⌘K` |
|---|---|
| ![Now Playing with cover, title, artists, album, a progress bar, the zone and the next works](media/now-playing.png) | ![The actions of Now Playing: Pause, Next Track, Previous Track, Forward 15 Seconds, Back 15 Seconds and Increase Volume](media/now-playing-actions.png) |

| Menu Bar Player | Single commands |
|---|---|
| ![The menu bar player with its Up Next submenu open](media/menu-bar.png) | ![The Roon commands in the Raycast search, with a field for the level next to Set Volume](media/commands.png) |

| Search Roon | Albums and actions |
|---|---|
| ![Search results for Miles Davis, grouped by artists, albums, composers, tracks and works](media/search.png) | ![A list of Miles Davis albums with the actions Open, Play Now, Play Next, Add to Queue and Start Radio](media/albums.png) |

| Browse Library | Genres |
|---|---|
| ![Browse Library with Library, Playlists, My Live Radio, Genres and Qobuz](media/library.png) | ![Genres with the number of artists and albums in each](media/genres.png) |

| Artists | An artist |
|---|---|
| ![The artists in the library with their photos and number of albums](media/artists.png) | ![The albums of Alice Sara Ott with Play Artist on top](media/artist.png) |

| An album | A playlist |
|---|---|
| ![The tracks of Kind of Blue with Play Album on top](media/album.png) | ![The tracks of a jazz playlist with covers and artists](media/playlist.png) |

| Show Queue | Select Zone |
|---|---|
| ![The queue with covers, artists and track lengths](media/queue.png) | ![The list of zones with their current track, state and volume, and the actions Use This Zone and Move Music Here](media/zones.png) |

## Commands

| Command | What it does |
|---|---|
| Now Playing | Cover, full title, artists, album, progress and the next tracks, with all playback controls under `⌘K` |
| Search Roon | Search your library and streaming services, and play what you find |
| Browse Library | Browse albums, artists, genres, composers and more |
| Play Playlist | Play one of your playlists |
| Play Live Radio | Play one of your stations |
| Show Queue | See up to 100 queued tracks and play from any of them |
| Select Zone | Choose the zone to control, or move the music to another zone |
| Menu Bar Player | Current track in the menu bar, with playback, volume, zone and the next 10 queued tracks in its menu. The title can be turned off in the settings |
| Toggle Play or Pause, Next Track, Previous Track | Playback |
| Rewind, Fast Forward | Move by 15 seconds |
| Toggle Shuffle, Toggle Repeat | Repeat switches between off, queue and track |
| Increase Volume, Decrease Volume, Toggle Mute, Set Volume | Volume of all outputs in the zone |
| Connect to Roon | Authorize the extension, once |

- In a list, `Enter` opens an artist or album and plays a track. `⌘K` shows the rest.
- For albums and tracks, `⌘⇧N` plays next, `⌘⇧A` adds to the queue and `⌘⇧R` starts radio.
- `Play Now` on an artist or composer shuffles their music, because Roon offers no plain play there.
- `Set Volume` uses the scale Roon shows for the zone, such as 0 to 100 or decibels.
- Roon queues a classical work as one item. Now Playing then shows what comes `After This Work`, because Roon does not tell which movements are left.
- Volume commands do not work on zones with a fixed volume.
- Some outputs only have volume up and down. `Toggle Mute` leaves them out, and `Set Volume` does not work in a zone that has one.

### Which zone is used

By default, commands and the widget stay with the zone you used last, so you can pause and resume in the same room. They move to another zone when music starts there and yours is not playing. A zone that was playing already takes over after an hour.
If your zone is gone, or nothing has been used yet, commands use a zone that is playing. If nothing is playing and it is not clear which zone you mean, they ask you to choose one instead of starting music in a room you did not mean.
A zone chosen in `Select Zone` is used for everything until you choose `Automatic` again. If that zone is missing, nothing falls back to another zone, so you cannot control music in another room by mistake. Grouping, ungrouping or renaming a zone in Roon keeps the choice.

## Widget

The widget is designed for classical music, where titles and artists are long. There is no cover art or progress bar, so the text gets the whole card.

### Display

| Line | Content |
|---|---|
| 1 | Play/pause icon, work or track title, and the movement in gray |
| 2 | Artists (performers, orchestra, composer), in gray |
| 3 | Album, in gray |

- Text wider than the card is cut off with `…`.
- A title that repeats the work name, such as `Work: Composer: Work: Movement`, is shortened to the work and the movement, so the movement stays visible.
- The card follows track changes. While Raycast is closed, it refreshes every minute.
- If the connection drops, the last track stays for up to 5 minutes with a disconnected icon. After that it shows `Not connected to Roon`.
- It shows `Nothing playing` when nothing is playing.

### Controls

| Action | How |
|---|---|
| Play/pause | Click the card or press `Enter` |
| Previous track | `⌥←` |
| Next track | `⌥→` |

## Requirements

- macOS and a Raycast version with widget support (tested on 2.18.1)
- A Roon Server running on the same network

## First run: authorize in Roon

After installing, authorize the extension once so it can control your Roon Server.

1. Run the `Connect to Roon` command in Raycast. A `Waiting for Roon` message appears, and it waits for 3 minutes.
2. Meanwhile, in Roon, open **the gear icon (Settings) > Extensions**.
3. Under **Discovered Roon extensions**, click **Enable** next to `Raycast`.

   ![The Extensions page in Roon settings, with an Enable button next to Raycast](media/roon-enable.png)

4. When Raycast shows `Connected to Roon`, you are done.
5. Add Roon's `Now Playing` widget in Raycast's `Manage Widgets` and make it as wide as it goes.

### If it is not listed

- `No extensions discovered` means `Connect to Roon` is not running. Run it again and check.
- The Mac running Raycast and the Roon Server must be on the same network.
- To revoke the authorization, remove it under **Authorizations > View** on the same page.

Raycast stops a widget a few seconds after it closes, so a separate command stays connected while you switch to Roon to approve it.
The authorization token is saved in Raycast's LocalStorage.

## Limitations

- Raycast widgets use fixed templates, so fonts, line count and icon size cannot be changed.
- The template with large cover art limits text to 40% of the card width, so it is not used.
- Favorites, ratings and adding tracks to playlists are not available, because the Roon APIs used here do not offer them.
- The widget does not show the next track. Roon can report a multi-movement work as a single queue entry, which hides the next movement.
