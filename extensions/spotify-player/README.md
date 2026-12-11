<p align="center">
   <img src="https://user-images.githubusercontent.com/372831/227213056-29a98faf-f897-4cd0-9c39-ca8f218a4190.png">
 </p>

Spotify's most common features, now at your fingertips. Search for music and podcasts, browse your library, and control the playback. Glance at what's currently playing directly from the menu bar.

## Commands

> Commands marked with "💸" require Spotify Premium. They control playback through the Spotify Web API [Player endpoints](https://developer.spotify.com/documentation/web-api/reference/start-a-users-playback), each of which states: _"This API only works for users who have Spotify Premium."_ On macOS the extension falls back to controlling the Spotify desktop app via AppleScript, so some of these may still work without Premium.
>
> Browse commands (Search, Your Library, Now Playing, Menu Bar Player) are free to view, but the playback actions inside them (Play, Add to Queue, Start Radio, Skip, etc.) require Premium. The Queue command is free to view too, but is marked 💸 because playing or adding to the queue from it requires Premium.

### Search

A single unified search command. Use this to search for artists, albums, songs, playlists, podcasts, and episodes. Use the dropdown menu to filter your search to a specific category. Each category offers contextual actions, so you can dive deeper into the search.

Playing a song from Search continues with Spotify recommendations (up to 50 songs). This requires Spotify Premium and access to Spotify's Recommendations endpoint, which is [unavailable to some applications](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api). Turn off **Continue with Recommendations** in the Search command's preferences to play only the selected song. If recommendations fail or return no playable songs, the rest of that song's album plays when it has one; otherwise only the selected song plays and a message says recommendations are unavailable. Album, playlist, artist, and podcast playback keep their existing behavior.

This setting does not control Spotify's native Autoplay setting or create an endless radio station. Spotify's shuffle and repeat settings still apply to playback.

### Your Library

Use this to see your saved artists, albums, songs, playlists, and podcasts. Similar to the "Search" command, it includes a category dropdown and contextual actions.

### Now Playing

See what's currently playing. Use the actions (⌘ K) for further actions, such as Play/Pause, Like/Dislike, Skip, Start Radio, Add to Playlist, Connect Device and more.

### Menu Bar Player

See what's currently playing in your Menu Bar. Click for further actions, such as Play/Pause, Like/Dislike, Skip, Start Radio, Add to Playlist, Connect Device and more. Refreshes every 10 seconds.

### Toggle Play/Pause (💸)

Use this to toggle the playback of the current song.

### Next (💸)

Use this to skip to the next song/episode.

### Previous (💸)

Use this to skip to the previous song/episode.

### Select Device (💸)

Use this to select a device to play music on.

## Disabled Commands

This extension includes a few commands that are disabled by default. You can enable them by going to the extension's settings. These commands are:

### Like

Use this to like the current song.

### Dislike

Use this to dislike the current song.

### Add Playing Song to Playlist

Use this to add the current song to a playlist of your choice.

The picker checks the selected playlist to offer Add or Remove and checks Spotify's playlist version before reusing that result when you run the action. Changed playlists are scanned again with progress feedback. If membership changed, the picker refreshes and asks you to choose the updated action. Raycast selects the first playlist when the picker opens, so that first check starts automatically. The **Check for duplicate songs in Quicklinks** preference applies only when adding directly through a Quicklink. Full playlist contents are no longer cached, so there is no cache refresh setting.

### Remove Playing Song from Playlist

Use this to remove the current song from the playlist it's in.

### Set Volume (💸)

Use this to set the volume to an arbitrary percent.

### Set Volume to 0% (💸)

Use this to mute the volume.

### Set Volume to 25% (💸)

Use this to set the volume to 25%.

### Set Volume to 50% (💸)

Use this to set the volume to 50%.

### Set Volume to 75% (💸)

Use this to set the volume to 75%.

### Set Volume to 100% (💸)

Use this to set the volume to 100%.

### Turn Volume Down (💸)

Use this to turn the volume down by 10%.

### Turn Volume Up (💸)

Use this to turn the volume up by 10%.

### Toggle Shuffle (💸)

Use this to toggle shuffle.

### Toggle Repeat (💸)

Use this to toggle repeat.

### Start Radio (💸)

Use this to start a radio station based on the current song.

### Copy URL

Use this to copy the URL of the current song/episode.

### Copy Artist And Title

Use this to copy the artist and track title of the current song/episode.

### Find Lyrics

Use this to find and display time-synced lyrics (with plain text fallback) for the currently playing song. Synced lyrics follow Spotify playback in real time, let you seek to any line by selecting it and pressing Return (**Seek to …**), control playback, or copy the lyrics and song information.

### Just Play (💸)

Use this to quickly start playing a song based on your query.

### Generate Playlist

Use this to get a playlist generated by Raycast AI based on a prompt. You can then add this playlist to Spotify or queue all the songs directly.

### Skip 15 Seconds (💸)

Use this to skip ahead 15 seconds.

### Back 15 Seconds (💸)

Use this to go back 15 seconds.

### Replay (💸)

Use this to replay the current song/episode from the beginning.

### Queue (💸)

Use this to see your queue and change what plays next. Select a song, then **Move up** (⌘⌥↑ / Ctrl+Alt+↑) or **Move Down** (⌘⌥↓ / Ctrl+Alt+↓) to place it above or below the song next to it. **Move to Next** (⌘⌥⇧↑ / Ctrl+Alt+Shift+↑) and **Move to End** (⌘⌥⇧↓ / Ctrl+Alt+Shift+↓) jump to the front or back. The current song keeps playing from the same position.

Raycast's list has no drag-and-drop, and Spotify's Web API has no queue-reorder call, so these actions replay the current song together with the new upcoming order. Spotify returns only the next 20 songs in that order, so a longer queue is cut down to them when it is rewritten. That needs Premium. A queue that includes a local file can't be reordered from the extension.

---

In order to use this extension, you'll need to authenticate with Spotify. This extension requires the following permissions [scopes](https://developer.spotify.com/documentation/web-api/concepts/scopes):

- `playlist-modify-private`: To update your playlist, including private ones.
- `playlist-modify-public`: To update your playlist.
- `playlist-read-collaborative`: To fetch your playlists, including collaborative ones.
- `playlist-read-private`: To fetch your playlists, including private ones.
- `user-follow-read`: To fetch your followed artists.
- `user-library-modify`: To update your liked songs/episodes.
- `user-library-read`: To fetch your liked songs, artists, albums, podcasts, and episodes.
- `user-modify-playback-state`: To control playback state, such as play/pause, skip, change volume, transfer playback, and more.
- `user-read-currently-playing`: To fetch what's currently playing.
- `user-read-playback-state`: To fetch playback state, such as volume, shuffle, repeat, and more.
- `user-read-private`: To fetch your country code, so we can display songs available in your location only.
- `user-top-read`: To fetch your top artists and tracks.
