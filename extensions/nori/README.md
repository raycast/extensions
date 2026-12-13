# nori for Raycast

Search your music, queue an album or switch playback devices from Raycast.
The extension connects to the open nori profile on this Mac.

## Connect nori

1. Open a [nori desktop](https://github.com/norifm/nori) build with the
   `raycast` feature enabled. Standard builds currently omit this feature.
2. Select your music profile and enable **Remote control and jams**.
3. Run **Search Music** in Raycast and type a song title.

To build the desktop client from a checkout with the bridge, follow
[nori's build instructions](https://github.com/norifm/nori/blob/master/docs/developers/building.md)
and run these commands from the nori repository root.

```sh
tools/with-resource.py build cargo build -j4 -p nori-desktop --features raycast
target/debug/nori-desktop
```

Quit any other copy of nori using that profile first.

Open **Manage Widgets** in Raycast and add **Quick Play** and
**Last 7 Days on This Mac**. Use Raycast's built-in **Now Playing**
for playback controls.

## Try it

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

The development build listens on a Unix socket in `~/.nori-raycast`
while a profile is open and remote control is enabled. Programs running
as your user can also access that socket. The extension uses the open
session and never needs your server credentials. Closing nori or turning
off remote control disconnects the extension. Ordinary builds omit the
bridge.

Run `npm test` for the socket client and `npm run build` to validate and
bundle the extension locally.
