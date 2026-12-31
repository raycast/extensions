# nori for Raycast

Search your music, queue an album or switch playback devices from Raycast.
The extension connects to the open nori profile on this Mac.

## Connect nori

1. Open nori 1.3.5 or newer on your Mac and select your music profile.
2. In **Settings → Library**, turn on **Local API**.
3. Run **Search Music** in Raycast and type a song title.

If you don't see **Local API**, update nori. For playback on another
device, also enable **Remote control and jams** on both devices.

Open **Manage Widgets** in Raycast and add **Quick Play** and
**Last 7 Days on This Mac**. Use Raycast's built-in **Now Playing**
for playback controls.

## Commands

**Toggle Favorite** adds the current song to favorites or removes it. You can run it without opening Search Music.

In **Search Music**, press Return to play, ⌘ Return to play next or
⇧ ⌘ Return to append. Press ⌘ K for favorites and playlists.
Use **Change Output** to pick another nori device or return to this Mac.
**Manage Queue** opens at the current song. Its action menu also lets
you browse earlier and later songs in long queues.

**Search Music** opens with up to nine picks. **Quick Play** shows the
first three. Home and Library pins come first in alphabetical order.
Recently played albums fill the remaining slots, newest listen first.
Type to search the library and use the filter to see one kind of result.

**Last 7 Days on This Mac** counts local plays and listening time.
Open it for **Listening History**, newest first across all dates.

With Raycast AI enabled, try “@nori play the next song” or “@nori find
an album by Air and play it next.” Raycast AI can receive the music
metadata returned by the tools.

## Connection

The extension uses nori’s local Unix socket at `~/.nori-api/active`.
While Local API is on, other apps running as your user can also read your
library and history and control playback. No server credentials are needed
in Raycast. Turn off Local API or close the profile to disconnect.
