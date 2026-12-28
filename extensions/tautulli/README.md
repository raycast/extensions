# Tautulli

Easily view all the active streams in your Plex instance using the Tautulli API!

*This extension is meant to connect to an already-existing Tautulli instance. If you don't have your own Tautulli instance (or you'd like to learn more), you can learn more at https://tautulli.com/.*

## Configuration

### Extension settings
- `Tautulli URL` (in the format `http://<your-ip>:<port>`)
- `Tautulli API Key`. This is the API key for your Tautulli instance. You can find it in your Tautulli Settings > Web Interface > API > API key

## Widget

The `Active Streams` widget shows the current streams at the top of Raycast's Root Search, without opening a command. To add it, run `Manage Widgets` in Raycast, find `Active Streams` and press Enter.

It uses the same settings as the extension. It updates live while Raycast is open, and every 5 minutes in the background.
