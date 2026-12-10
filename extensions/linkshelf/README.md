# LinkShelf

Search, open, and save bookmarks from Raycast on macOS and Windows. A free LinkShelf account supports 50 bookmarks. All four commands work on the free Raycast plan.

## Connect your account

1. Sign in to [LinkShelf](https://www.linkshelf.tech/dashboard). Open the dashboard account menu and select **Raycast**.
2. Generate a token, copy it, and paste it into **Raycast Settings → Extensions → LinkShelf → LinkShelf API Token**. A token created for the iOS Shortcut needs to be replaced with a Raycast token.
3. Run **Search Bookmarks**. To disconnect a device, revoke its token in the same dashboard menu and clear its token preference.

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

Bookmark requests send your password preference in a bearer header to the LinkShelf HTTPS API. Raycast caches the first page of recent searches and collection data locally per token. Favicons use Raycast’s configured favicon provider and receive only the site origin. You can browse cached results during a connection failure. Saving and deleting require a connection.

Developed by Mohd Kaif ([btwitskaif69](https://www.raycast.com/btwitskaif69)).
