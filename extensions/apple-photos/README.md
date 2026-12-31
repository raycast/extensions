# Apple Photos

Search your Photos library from Raycast the way the Photos app does, then copy or paste any photo or video into the app you're in.

## Commands

### Search Photos

Type to run the same search as the Search field in Photos: people, places, things and scenes ("beach", "drawing"), text in your pictures, dates, media types ("screenshot", "video"), and Photos' own matches by meaning, in the language Photos runs in. While Photos searches, the items whose filename contains what you typed show at once, and so do those taken in a year, month or day typed as `2024`, `2024-05` or `2024-05-17`. With nothing typed, you see your latest items; scroll to go back through your whole library. Items are grouped by date as in Photos: Today, Yesterday, the days of the past week, then months.

The dropdown narrows either to photos, videos or favorites, to one of Photos' media types (Live Photos, Portraits, Selfies, Panoramas, Slo-mo, Time-lapse, Screenshots), to one of your albums, or to a person you named in Photos.

With the Layout preference set to List, the selected item's preview, details and text show beside the list.

- **Copy to Clipboard** (↵): exports the item from Photos with your edits and copies the file
- **Paste to [App]** (⌘↵): the same, pasted into the app you were using before Raycast
- **Copy Text** (⌘⇧T): the text in a photo or screenshot, line by line in reading order, each item on a receipt followed by its price; a toast says when there is none
- **Show Details** (⌘I): the item larger, with what Photos' Info shows: date, camera, lens and exposure, dimensions and size, place, people, albums, title and caption, and the text in it
- **Open in Photos** (⌘O): shows the item in Photos
- **Show in Maps** (⌘⇧M): where the item was taken, for items with a location
- **Quick Look** (⌘Y): a larger preview without leaving Raycast; a video plays, with your edits
- **Add to Favorites** and **Remove from Favorites** (⌘⇧F): the heart of Photos, on photos and videos; the grid and Show Details show it at once, and under the Favorites filter an item you take out leaves the list
- **Add to Album** (⌘⇧A): one of your albums, those already holding the item checked, or a new album
- **Export** (⌘⇧E): the item with your edits, into Downloads or the Export Folder preference; an unedited video, PNG or GIF is copied as it is, without a new render or a JPEG in its place. **Export Unmodified Original** (⌘⌥⇧E): the original as it was imported, a Live Photo with its movie. A file of the same name already there is kept, and the new ones are numbered
- **Open with** (⌘⇧O): a copy of the item in another app, such as Preview or an editor; an edited item opens as Photos renders it, an unedited one as its original, RAW included (of a RAW+JPEG pair, the JPEG). Changes saved in that app stay in the copy and don't reach Photos
- **Set as Desktop Picture** (⌘⇧D): the photo, with your edits, on every screen, in the Space each one shows; it asks first
- **Larger Thumbnails** (⌘+) and **Smaller Thumbnails** (⌘−): in the grid, remembered between launches
- **Refresh** (⌘R)

Edited items and HEIC photos are copied as Photos renders them, a JPEG with your edits; an unedited PNG, JPEG, GIF or video is copied as its original file.

The text is read on your Mac by Live Text, the engine behind Photos' Copy All, in its blocks and reading order. It is read from the full-size picture your library keeps, with your edits, so a screenshot's small print reads right, and a long scrolled screenshot is read in pieces down it; when iCloud keeps the original, from the preview Photos keeps of it (about 1,000 pixels on its longer side), and when there is none, Copy Text, or Ray reading an item's details, exports the photo from Photos first. Show Details and the List show up to 1,000 characters of it; Copy Text copies all of it. A read takes well under a second on a photo; the first on a Mac can take longer, and the pane and Copy Text's toast say so. The text read is kept in the extension's cache, so an item is read once until you edit it; a photo with no text is read again the next time you open the command.

### Paste Recent Photo

Pastes your latest photo into the frontmost app, with no window in between. Give it a hotkey for the fastest workflow.

### Paste Recent Screenshot

Pastes your latest screenshot in Photos into the frontmost app, as Paste Recent Photo does. Photos keeps the screenshots of your iPhone and iPad; those taken on a Mac stay in its Screenshots folder unless you import them.

### Import to Photos

Imports photos and videos into Photos: the files selected in Finder when you start it from Finder, otherwise the files or the image on the clipboard. The form shows the files before anything is imported, and you can change them. Choose one of your albums, or New Album, to put them in an album too.

Photos checks for duplicates and asks in its own window when it finds one; turn on Import duplicates without asking to skip the check. An image from the clipboard is saved first, as it is when it is a HEIC, JPEG or PNG and as a PNG otherwise, in the extension's support folder. Once Photos has imported it, it is removed when your library keeps its own copy, and stays when the library is set not to copy what it imports, as Photos then points at that file. An image Photos didn't import is removed by the next Import; after an import that failed partway, when Photos may have taken it, it stays.

## Widgets

Add them to Root Search with Manage Widgets. They read your library as Search Photos does, and never open Photos on their own.

### Latest Photos

Your newest photos and videos, up to twelve, with the thumbnails Photos keeps: when each was taken, the place Photos names for it, a heart on your favorites and a video's length. Click one to see it in Photos. A narrower card shows fewer, the newest first. The card's own actions open Search Photos, for the rest of your library, and Photos.

![Latest Photos widget in Root Search, with the place and the time of the two newest photos](media/latest-photos-widget.png)

### On This Day

Photos and videos you took on this day in earlier years, up to twelve: how many years ago, and the place Photos names for each, or else its date. Each year shows one before any shows two, last year first, with your favorites first within a year; the choice changes every day. When this day has none, the same week in earlier years shows instead, and when that has none either, anything you took a year ago or more. Screenshots are left out. Click one to see it in Photos.

![On This Day widget in Root Search, with a photo from last year in Rome and one from two years ago in Florence](media/on-this-day-widget.png)

### Library Stats

How many photos, videos and screenshots you took this year, from New Year's midnight where you are, and how many items your library holds. Photos are counted as Photos counts them, screenshots included.

![Library Stats widget in Root Search, with the photos and videos taken this year](media/library-stats-widget.png)

While a card is on screen it reads your library again every minute, so a photo you just took shows up; a hidden card is refreshed every 15 minutes (Latest Photos) or every hour (On This Day, Library Stats).

## Ask Ray

In Raycast AI, mention `@apple-photos` and ask in your own words:

- "find the screenshot with the Wi-Fi password and paste it here"
- "how many photos did I take at the sea this summer?"
- "make an album 'Christmas 2026' with last night's photos"
- "which camera took my latest photo, and where was it?"
- "what was the total on the receipt I photographed yesterday?"
- "add the photos of my dog from yesterday to Favorites"

![Raycast AI answering "how many photos did I take in summer 2025, and where?" with the count and the place of each photo](media/ask-ray.png)

Ray searches your library with the same search as Search Photos, narrowed to a media type, an album, a person or a span of dates, and counts every match while it lists them a page at a time. It reads an item's details as Show Details shows them, the text in it included, copies an item to the clipboard, or pastes it into the app in front of Raycast, the one it names when it asks; if that app is no longer in front by the time the item is exported, it copies the item instead of pasting it elsewhere. It adds items to Favorites or to one of your albums, or makes a new album with them; an album whose name already exists is never made twice.

Ray asks before it changes anything: what goes on the clipboard, the app an item is pasted into, the items that change and the album they go into. It doesn't ask when there is nothing to change, such as an item already in Favorites or already in the album.

The pictures themselves never reach Raycast AI. What the tools return to answer you does, and nothing else:

- **Search Photos**: how many items match, the search as it ran (with the album's and the person's name), and for each item listed its id, date, kind (photo, video, screenshot…), filename, whether it's a favorite, and the place Photos names for it (as a rule a town and a country), never coordinates.
- **Get Photo Details**: the same for one item, with whether it's edited, its length, dimensions and file size, camera, lens and exposure, its coordinates and an Apple Maps link, the people named in it, the albums holding it, its title and caption, each cut at 500 characters, and the text in a photo or screenshot, read on your Mac, a long one as its first and last 300 characters.
- **Copy Photo** and **Paste Photo**: the item as Search Photos lists it, the exported file's name, and the app it was pasted into.
- **Set Favorite**, **Add to Album** and **Create Album**: the ids of the items changed and of those already as asked, and the album's name.
- When an album or a person isn't found, the error lists the names of your albums or of the people you named (up to 30) for Ray to choose from; when several share a name, their ids, how many items each holds, and the people's full names.

## Preferences

| Preference    | Default   | Description                                                           |
| ------------- | --------- | --------------------------------------------------------------------- |
| Recent Items  | 24        | How many items to show at a time, before you search and as you scroll |
| Layout        | Grid      | Thumbnails in a grid, or a list with each item's details beside it    |
| Export Folder | Downloads | Where Export puts the items it exports                                |

## Permissions

The extension reads your System Photo Library directly, wherever it lives (renamed or on another disk), for your latest items and the thumbnails Photos already keeps, and asks Photos itself to search and to export. macOS asks for two permissions:

- **Full Disk Access** for Raycast (System Settings › Privacy & Security › Full Disk Access): macOS lets only apps with it read the Photos library. Without it the extension shows a button that opens the right settings pane.
- **Automation** of Photos by Raycast: macOS asks the first time you search, copy, or change something in Photos (Favorites, albums, an import).

Setting the desktop picture needs no permission.

The first search opens Photos in the background, which takes a few seconds; later searches take about a second. Photos stays open afterwards, as it would if you had opened it yourself.
