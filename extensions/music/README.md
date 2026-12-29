<p align="center" style="display:flex">
	<img width="50" src="./assets/icon.png">
</p>

# Music

> Apple music extension

![sc1](./assets/screnshot-1.png)
![sc2](./assets/screnshot-2.png)

## Widgets

Run **Manage Widgets** in Raycast and add **Made for You** or **Recently Played**. Select either widget and press Return to sign in to Apple Music if needed. Both use the same account as Search Apple Music.

- **Made for You** shows the personal mixes Apple returns in your recommendations, including the last update when available.
- **Recently Played** shows recent albums and playlists. Choose **Configure Widget** → **Show** → **Songs** for individual tracks.

Choose **Tiles** or **List** for each widget. Click an item to open its page in Music, or search for it if it has no catalog link. The widgets do not start playback or change volume. Use **Refresh** in the action panel to bypass the cache.

## Troubleshooting

- Enable **Start Playlist** in Raycast Settings → Extensions → Music. It is disabled by default.
- **Add to Playlist** favorites the current track when you choose Music's smart Favorite Songs or Favourite Songs playlist. **Favorite Track** does the same directly.
- Music may not expose a station's current track to AppleScript. If Add to Playlist cannot access it, add the song in Music first.
- If **Add to Library** creates an entry with an incorrect date or does not sync it to your cloud library, use **Search Apple Music** and its **Add to Library** action. That command uses the Apple Music API and requires sign-in. The current-track shortcut still uses Music's AppleScript duplication command.
- If Music stops responding after sleep, reopen Music and retry. Script timeouts prevent indefinite waits but cannot repair Music's internal state.

## Development

Run `npm test`, `npx tsc --noEmit`, `npm run build`, and `npm run lint`.
The regression suite covers subprocess handling, search ranking, metadata parsing, and generated scripts. Playback, cloud sync, and station behavior also need testing in Raycast with Music on macOS.
