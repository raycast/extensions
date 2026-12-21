# LinkShelf

Search your LinkShelf library, open a collection, or save a link from Raycast on macOS and Windows. All four commands work with a free Raycast account and a [free LinkShelf account](https://www.linkshelf.tech/pricing).

## Connect your account

1. Sign in to the [LinkShelf dashboard](https://www.linkshelf.tech/dashboard). Click your name at the bottom of the sidebar and choose **Integrations → Raycast**.
2. Give this computer a name, such as **Work Mac**. Select **Generate**, then **Copy**. LinkShelf shows the full token only once.
3. In Raycast, open **Settings → Extensions → LinkShelf** and paste the token into **LinkShelf API Token**.
4. Run **Search Bookmarks**. If your library is empty, copy a web address and run **Save Clipboard URL**, then search for the domain.

Use a separate Raycast token for each computer. You can add another without removing an existing one. To disconnect a computer, revoke its named token under **Integrations → Raycast** and clear the token in that computer's Raycast settings.

## Commands

- **Search Bookmarks** searches titles, URLs, descriptions, and tags. Choose a collection in the dropdown or toggle the detail pane to inspect a bookmark.
- **Browse Collections** shows the collections from your LinkShelf dashboard and their bookmark counts. Press Enter to browse a collection.
- **Quick Save Bookmark** opens an editable form with optional title, description, tags, and collection. On macOS it can read a single active tab with the Raycast Browser Extension. It falls back to the clipboard when tab access is unavailable or ambiguous. Windows uses the clipboard.
- **Save Clipboard URL** saves a copied URL without assigning a collection. You can find it under **All Bookmarks**. Saving the same URL again keeps the existing bookmark.

| Action | macOS | Windows |
| --- | --- | --- |
| Open bookmark | Enter | Enter |
| Copy URL | ⌘ C | Ctrl C |
| Copy Markdown link | ⌘ Shift C | Ctrl Shift C |
| Toggle details | ⌘ D | Ctrl D |
| Open LinkShelf | ⌘ Shift O | Ctrl Shift O |

## Access and privacy

The extension sends your Raycast token to the LinkShelf API over HTTPS. It can read your collections and search, save, and delete bookmarks. Keep the token private. Raycast caches recent results and collections locally per token. Saving and deleting require a connection. Raycast’s configured favicon provider receives the site origin.

Developed by Mohd Kaif ([btwitskaif69](https://www.raycast.com/btwitskaif69)).
