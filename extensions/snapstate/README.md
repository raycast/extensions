# SnapState for Raycast

Restore complete Mac workspaces from Raycast.

This is a companion to the native SnapState app, the paid Mac app that restores saved window layouts across apps and displays. [Get SnapState](https://getsnapstate.com/?utm_source=raycast&utm_medium=store&utm_campaign=raycast-store) before using these commands. The extension only reads a small local index containing workspace names and counts, then asks SnapState to perform the native capture or restore. Window positions, titles, browser URLs, and full workspace snapshots stay inside SnapState.

## Commands

- **Restore Workspace** — search saved SnapState workspaces and restore one.
- **Save Current Workspace** — name and capture the current Mac workspace.

SnapState must be installed and activated for capture and restore. The extension does not duplicate the Accessibility or Apple Events functionality of the native app.

## Privacy

The extension reads only `~/Library/Application Support/SnapState/raycast-workspaces.json`. The native app owns the full workspace data and restoration process.

## License

MIT
