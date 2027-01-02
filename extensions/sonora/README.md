<div align="center">

<img src="media/banner.svg" alt="Sonora for Raycast: your music, one keystroke away">

**[Get Sonora](https://sonorahq.org)** · **[Commands](#commands)** · **[Set up](#set-up)** · **[Battery](#battery)**

</div>

Skip a song, save it to a playlist or line up the next one, without leaving what you're doing. Give your favorites a hotkey and you won't even need to open Raycast.

<table>
  <tr>
    <td width="50%"><img src="media/queue.webp" alt="The queue in Raycast, with the current song's album art and the songs that are next"></td>
    <td width="50%"><img src="media/volume.webp" alt="The Volume command in Raycast, showing 100% with -5 typed as the change"></td>
  </tr>
  <tr>
    <td align="center"><sub>See what's playing and what's next</sub></td>
    <td align="center"><sub>Type <code>-5</code> to turn it down a little</sub></td>
  </tr>
</table>

## Commands

### Listen

| Command                          | What happens                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Search Music**                 | Find a song, album, artist or playlist, then play it, queue it or open it in Sonora                        |
| **Now Playing**                  | Shows the song right next to its name. Press `Return` for the album art and queue                          |
| **Queue**                        | See the next 100 songs, then jump to one, reorder them or remove some                                      |
| **Open Playlist**                | Find one of your playlists, then play it or open it in Sonora                                              |
| **Play / Pause**                 | Pauses the music, or picks up where you left off                                                           |
| **Next Song**, **Previous Song** | Skip either way. Each shows the song you'll land on before you press it                                    |
| **Volume**                       | Type `40` to set the level, or `+5` and `-5` to nudge it                                                   |
| **Toggle Mute**                  | Silences Sonora and leaves your other sounds alone                                                         |
| **Toggle Shuffle**               | Mixes up what's next. Run it again to turn that off                                                        |
| **Cycle Repeat**                 | Each press moves on: repeat everything, repeat this song, or don't repeat                                  |
| **Switch Music Service**         | Move Sonora from, say, Apple Music to Spotify. This stops the music and clears the queue, so it asks first |

### Save and share

| Command                                  | What happens                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| **Like / Unlike Song**                   | Likes the current song. Run it again to take that back                            |
| **Copy Song Link**                       | Copies a link to the current song, ready to paste to a friend                     |
| **Add Current Song to Playlist**         | Pick a playlist from a list. If the song's already there, it won't be added twice |
| **Set Default Playlist**                 | Choose the playlist you add to most, one for each music service                   |
| **Add Current Song to Default Playlist** | Adds straight to that playlist, with no list to go through. Made for a hotkey     |
| **Create Playlist from Current Song**    | Type a name to start a new playlist with this song in it                          |
| **Remove Current Song from Playlist**    | Takes the song out of the playlist you're listening to. It stays in your library  |

> **Tip:** run Now Playing, Volume, Mute, Shuffle, Like, Next and Previous once each. From then on, Raycast shows their song or setting next to their name.

## Set up

1. Install [Sonora](https://sonorahq.org), open it and sign in to your music service.
2. Run any of the commands above in Raycast while Sonora is open.
3. Give the ones you use most a hotkey in Raycast Settings → Extensions → Sonora.

If Sonora isn't where its installer puts it, set its location in the extension's settings.

## Good to know

- **Sonora has to be running.** If it isn't, the message has a button that opens it.
- **Removing is careful.** It takes out every copy of the song, so if there's more than one, you're asked to run it again. Sonora then shows **Undo** for a few seconds.
- **When it can't tell** whether a playlist already has your song, such as a brand-new playlist or one you just changed in Sonora, it doesn't add it right away. Check in Sonora, or run the command again to add it.
- **Music services:** Open Playlist works with Apple Music, Spotify, Tidal, Deezer, YouTube Music and SoundCloud. Copy Song Link works with all of those except SoundCloud. Neither works with your own files.
- **Pictures in Search Music** come straight from the services' own public lookups, without your account. Apple Music and Deezer also give the album, year, number of songs and explicit mark. Artists on Apple Music, and everything from Tidal or your own server, show an icon instead.
- **On Windows,** Search Music stays on your last search after you queue songs and close Raycast. On a Mac it goes back to the start. There is no Linux version, because Raycast has none.

## Battery

> [!NOTE]
> To show the current song, volume and more in Raycast's search, this extension checks Sonora every 30 seconds, even while Raycast is closed. That uses about 2% of the battery, or around 5–7 minutes per charge, on a 2018 MacBook Pro. **_This is only an estimate_**, from a 20-minute test on battery with the Mac nearly idle. Your computer will differ.

- **What you do through the extension** shows right away.
- **What changes in Sonora itself,** such as the next song starting, can take up to 30 seconds to show.
- **To use even less,** turn off Now Playing in Raycast's settings. The other commands keep working, but the text next to them can be up to 10 minutes old.

---

<div align="center">
<sub>An unofficial extension, not affiliated with Sonora or Raycast. The Sonora name and icon belong to the <a href="https://github.com/sonorahq/sonora">Sonora project</a>. MIT licensed. The <a href="https://github.com/harmeepatel/raycast-sonora">source code</a> has the tests and speed measurements.</sub>
</div>
