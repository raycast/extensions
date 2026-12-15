# MemeStash Changelog

## [X Post Links and Full-Size X Images] - {PR_MERGE_DATE}

- Save Meme accepts X post links again, through the official X API. Add your own X API bearer token in the preferences. Photo links such as `/photo/2` save that photo, and GIFs and videos become looping GIFs
- Images copied from X are saved at their original size, not the small preview

## [Save Meme, Add Text, and Faster Grid] - 2026-12-15

- New **Save Meme** command: saves what you copied with one key and no form. It accepts X GIFs (a copied video address becomes a looping GIF), Threads and Giphy GIFs, a browser "Copy Image" (the animated original, not the static bitmap), image URLs, screenshots and other bitmaps, and selected Finder files
- New **Add Text** action (⌘T): a native caption editor. Drag the text into place, pick a font and colors, and press ⌘↩. GIFs keep every frame. The edited copy goes on the clipboard and the original does not change
- New **Save from Clipboard History** action (⌘N) to save one of your last 6 clipboard entries
- The grid shows small static thumbnails and plays the selected GIF, so large libraries open quickly
- Recently pasted or copied memes come first
- New **Primary Action** preference: Enter can paste (default) or copy. Copy to Clipboard is now ⌥⇧⌘C, and Open Library Folder is ⌘O
- Images added to or deleted from the library folder in Finder show up when you open Search MemeStash, with no Rebuild Index needed
- GIFs over 1 MB are made smaller with gifsicle when you save them, if it is installed
- Index writes are locked, so two commands cannot overwrite each other's changes. A damaged `index.json` is kept as a backup when Rebuild Index replaces it
- New **Import from Meme Library** action (⇧⌘I): copies a Meme Library folder into MemeStash with its titles, tags, and use counts
- Existing libraries and `index.json` files work without changes

## [Initial Version] - 2026-09-10

- Search your image/meme library in a thumbnail grid, fuzzy-filtered by name and keywords
- Paste the selected image into the frontmost app, with copy and show-in-Finder fallbacks
- Add images from a file picker, the clipboard, or the current Finder selection
- Edit names and keywords, and delete entries (moved to the Trash)
- Configurable library folder; rebuild the index to import images added outside the extension
