# Downloads Manager

Search and organize your downloads

## Preview files

The detail pane shows file metadata. Show Preview also displays text file contents. To preview images, PDFs, and other files on macOS, select a download and press `⌘Y` or choose Quick Look from the Action Panel. Quick Look works in both list and grid layouts.

## Widgets

**Latest Downloads** shows up to nine of the newest items in your downloads folder, sorted by the Latest Download Order preference. Each row shows the file icon, the name and a relative time for the date that order uses. While the card is shown, it reloads when the folder changes.

- Click an item to open it. Set the widget's Primary Action preference to copy it to the clipboard instead.
- Each item's action panel also has Show in Finder (File Explorer on Windows), and Copy to Clipboard or Open.
- Click the card to open Manage Downloads. The widget does not move or delete files.

## Delete Latest Download via Deeplink

Use a background deeplink to delete the latest download without focusing Raycast:

```sh
open -g 'raycast://extensions/thomas/downloads-manager/delete-latest-download?launchType=background'
```

Trash mode runs immediately. Permanently Delete mode requires approving a foreground deletion before background deletion is enabled; after that approval, the background deeplink can permanently delete without showing a prompt. Foreground permanent deletion still asks for confirmation every time. Canceling a foreground permanent deletion disables background permanent deletion until the next foreground approval. Use the Toggle Deletion Behavior command to switch between Trash and Permanently Delete.
