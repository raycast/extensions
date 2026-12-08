# MemeStash

A [Raycast](https://raycast.com) extension for your own curated library of images and memes — like Raycast's "Search Emoji & Symbols", but for pictures. Search by keyword, pick one, and it pastes straight into the app you were just in.

## Commands

- **Search MemeStash** — a grid of your images, fuzzy-filtered across each image's name and keywords. The primary action pastes the picked image into the frontmost app; a secondary action (⌥⇧⌘C) copies it to the clipboard for a manual ⌘V. The **Primary Action** preference swaps them, so Enter copies. Recently used images come first, the selected GIF plays, and images you add to or delete from the library folder in Finder show up at once. ⌘O opens the library folder.
- **Save Meme** — saves what you just copied with one key and no form. Add a name and keywords later with Edit Details (⌘E).
- **Add to MemeStash** — add an image from a file picker, the clipboard, or your current Finder selection, with a name and comma-separated keywords.

Tip: give Save Meme and Search MemeStash hotkeys in Raycast Settings → Extensions.

## Save Meme

| Where                       | What to copy                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| X                           | On the post, **Share → Copy link**. Save Meme downloads the MP4 and converts it to a looping GIF.                               |
| Threads                     | Click the GIF to open it, then right-click → **Copy Image**. A post link alone does not work, because Threads needs a login.    |
| Any web page                | Right-click the image → **Copy Image** or **Copy Image Address**. Save Meme downloads the original file, so GIFs stay animated. |
| Giphy                       | Copy the page link or the image. Save Meme gets the full-size GIF, not the small preview.                                       |
| Finder                      | Select image files and run Save Meme while Finder is in front.                                                                  |
| A screenshot or another app | Copy the image (for example ⌃⇧⌘4). It is saved as a PNG.                                                                        |
| Earlier clipboard entries   | In Search MemeStash, press ⌘N and pick one of your last 6 clipboard entries.                                                    |

Optional tools (install with Homebrew):

- [ffmpeg](https://ffmpeg.org) converts X videos and animated WebP files to GIFs: `brew install ffmpeg`.
- [gifsicle](https://www.lcdf.org/gifsicle/) makes GIFs over 1 MB smaller when you save them: `brew install gifsicle`. Without it, GIFs keep their original size.

## Coming from Meme Library?

In Search MemeStash, press ⇧⌘I (Import from Meme Library) and choose your Meme Library folder (`~/Memes` by default). MemeStash copies the memes with their titles, tags, and use counts. Your Meme Library folder does not change, and running the import again adds only what is new.

## Add Text

Select a meme and press ⌘T. A small editor opens: type a caption, drag it into place, pick a font and colors, and press ⌘↩. The copy with text goes on the clipboard, and every GIF frame keeps the text. The original image does not change.

## How it works

Your library is a single folder containing your image files plus one `index.json` manifest that is the source of truth. By default this lives at `~/Pictures/MemeStash`; change it via the extension's **Library Folder** preference.

Each image is identified by a content hash (sha256 of the file), so re-adding the same picture updates it in place instead of creating a duplicate, even if the filename differs. The manifest records each image's name, keywords, dimensions, size, and last-updated time. Because the folder is self-contained and references images by relative name, you can keep it in iCloud Drive or another synced location.

### A note on pasting

Pasting inserts the image **inline** in apps that support inline images (e.g. Messages, Notes). **Slack** has no concept of an inline image inside a message, so the image is added as an upload/attachment instead — that's expected. Pasting the file (rather than raw image data) also keeps animated GIFs animated.

## Development

This extension uses **npm** (not pnpm or yarn).

```sh
npm install
npm run dev                 # develop with live reload in Raycast
npx ray build -e dist       # build / typecheck
npx ray lint                # lint (add --fix to autofix)
```

Requires macOS (uses the built-in `sips` tool to read image dimensions and make thumbnails) and Xcode to compile the Add Text editor in `swift/`.
