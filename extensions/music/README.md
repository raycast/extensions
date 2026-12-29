<p align="center" style="display:flex">
	<img width="50" src="./assets/icon.png">
</p>

# Music

> Apple music extension

![Start Playlist showing library and Apple Music playlists](./media/screenshot-1.png)
![Music commands in Raycast search results](./media/screenshot-2.png)

## Widgets

Run **Manage Widgets** in Raycast and add **Made for You** or **Recently Played**. Select either widget and press Return to sign in to Apple Music if needed. Both use the same account as Search Apple Music.

Choose **Tiles** or **List** for each widget. Click an item to open its page in Music, or search for it if it has no catalog link. The widgets do not start playback or change volume. Use **Refresh** in the action panel to get the latest results.

### Made for You

See your personal mixes and when each was last updated, if available. The default layout shows tiles. [Preview the list layout](./media/made-for-you-list.png).

![Made for You with four personal mixes in tiles](./media/made-for-you-tiles.png)

### Recently Played

See recent albums and playlists in a list. Choose **Configure Widget** → **Show** → **Songs** for individual tracks. [Preview the tile layout](./media/recently-played-tiles.png).

![Recently Played with albums in a list](./media/recently-played-list.png)

## Troubleshooting

- Enable **Start Playlist** in Raycast Settings → Extensions → Music. It is disabled by default.
- **Add to Playlist** favorites the current track when you choose Music's smart Favorite Songs or Favourite Songs playlist. **Favorite Track** does the same directly.
- Music may not expose a station's current track to AppleScript. If Add to Playlist cannot access it, add the song in Music first.
- If **Add to Library** creates an entry with an incorrect date or does not sync it to your cloud library, use **Search Apple Music** and its **Add to Library** action. That command uses the Apple Music API and requires sign-in. The current-track shortcut still uses Music's AppleScript duplication command.
- If Music stops responding after sleep, reopen Music and retry. Script timeouts prevent indefinite waits but cannot repair Music's internal state.

## Development

Run `npm test`, `npx tsc --noEmit`, `npm run build`, and `npm run lint`.
The regression suite covers subprocess handling, search ranking, metadata parsing, and generated scripts. Playback, cloud sync, and station behavior also need testing in Raycast with Music on macOS.
