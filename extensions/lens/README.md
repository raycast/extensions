# Lens for Raycast

Send links from your Mac to [Lens](https://lens.maximos.work) on your iPhone or iPad, and browse the bookmarks, tabs, and links synced through iCloud.

## Requirements

- macOS with [Lens for Mac](https://lens.maximos.work) installed (`com.angelakismax.browser`) and iCloud sync enabled.
- **Automation** access for Raycast when reading a tab from Safari, Chrome, Arc, Brave, Microsoft Edge, Vivaldi, Orion, Chromium, or Dia.
- [Raycast Browser Extension](https://www.raycast.com/browser-extension) for other browsers, such as Firefox, if you want to send the active tab with the Browser Extension API.

## Commands

- **Send Active Browser Tab to Lens**: Send the frontmost browser tab's URL and title.
- **Send Selected Link to Lens**: Extract an `http://` or `https://` URL from the selected text, falling back to the clipboard, and send it.
- **Search Lens Bookmarks**: Search synced bookmarks, filter by Space, and open, copy, send, or refresh results.
- **Search iPhone Tabs**: Search open tabs synced from Lens on your iPhone or iPad. Tabs synced from your Mac are excluded, and a device filter appears when more than one device contributes tabs.
- **Links from iPhone**: View links sent from Lens on your iPhone and waiting on your Mac. Open a link, send it back to Lens, dismiss it with `⌃X` and undo with `⌘Z`, or restore all dismissed links.

### Links from iPhone preferences

- **Dismiss Links on Open** (on by default): Hide a link after opening it.
- **Dismiss Links After Send Back** (off by default): Hide a link after sending it back to Lens.

Dismissal state is stored in Raycast's local storage. Lens's own `cache.json` and menu bar queue are not modified.

## How links are sent

The extension finds Lens for Mac and opens its `sendtolens://` URL scheme:

```text
sendtolens://send?url=<percent-encoded-url>&title=<percent-encoded-title>
```

Bookmarks and synced tabs are read from Lens's local iCloud files:

- `bookmarks-icloud.json`
- `cache.json`

You can open that folder from the **Open Lens Data Folder** action on any error screen.

## Development

```bash
npm install
npm run dev
```

Run the checks and tests:

```bash
npm test
npm run lint
npm run build
```

Store screenshots live in `metadata/` as 2000 × 1250 px (16:10) PNGs. To replace them, open a command with `npm run dev`, run Raycast's **Capture Window** command, and tick **Save to Metadata**. Then run `npm run publish`. This opens a pull request against the Raycast extensions repository; nothing is published until that pull request is merged.
