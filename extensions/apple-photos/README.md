# Apple Photos

Search your Photos library from Raycast the way the Photos app does, then copy or paste any photo or video into the app you're in.

## Commands

### Search Photos

Type to run the same search as the Search field in Photos: people, places, things and scenes ("beach", "drawing"), text in your pictures, dates, media types ("screenshot", "video"), and Photos' own matches by meaning, in the language Photos runs in. While Photos searches, the items whose filename contains what you typed show at once, and so do those taken in a year, month or day typed as `2024`, `2024-05` or `2024-05-17`. With nothing typed, you see your latest items; scroll to go back through your whole library. Items are grouped by date as in Photos: Today, Yesterday, the days of the past week, then months.

The dropdown narrows either to photos, videos or favorites, to one of Photos' media types (Live Photos, Portraits, Selfies, Panoramas, Slo-mo, Time-lapse, Screenshots), to one of your albums, or to a person you named in Photos.

With the Layout preference set to List, the selected item's preview and details show beside the list.

- **Copy to Clipboard** (↵): exports the item from Photos with your edits and copies the file
- **Paste to [App]** (⌘↵): the same, pasted into the app you were using before Raycast
- **Show Details** (⌘I): the item larger, with what Photos' Info shows: date, camera, lens and exposure, dimensions and size, place, people, albums, title and caption
- **Open in Photos** (⌘O): shows the item in Photos
- **Show in Maps** (⌘⇧M): where the item was taken, for items with a location
- **Quick Look** (⌘Y): a larger preview without leaving Raycast; a video plays, with your edits
- **Larger Thumbnails** (⌘+) and **Smaller Thumbnails** (⌘−): in the grid, remembered between launches
- **Refresh** (⌘R)

Edited items and HEIC photos are copied as Photos renders them, a JPEG with your edits; an unedited PNG, JPEG, GIF or video is copied as its original file.

### Paste Recent Photo

Pastes your latest photo into the frontmost app, with no window in between. Give it a hotkey for the fastest workflow.

## Preferences

| Preference   | Default | Description                                                           |
| ------------ | ------- | --------------------------------------------------------------------- |
| Recent Items | 24      | How many items to show at a time, before you search and as you scroll |
| Layout       | Grid    | Thumbnails in a grid, or a list with each item's details beside it    |

## Permissions

The extension reads your System Photo Library directly, wherever it lives (renamed or on another disk), for your latest items and the thumbnails Photos already keeps, and asks Photos itself to search and to export. macOS asks for two permissions:

- **Full Disk Access** for Raycast (System Settings › Privacy & Security › Full Disk Access): macOS lets only apps with it read the Photos library. Without it the extension shows a button that opens the right settings pane.
- **Automation** of Photos by Raycast: macOS asks the first time you search or copy.

The first search opens Photos in the background, which takes a few seconds; later searches take about a second. Photos stays open afterwards, as it would if you had opened it yourself.
