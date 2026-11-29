# X Media Downloader

Raycast extension that downloads the images, videos and GIFs of an X (Twitter) post. Forked from [twitter-video-downloader](https://github.com/raycast/extensions/tree/c4e0f79975a011e16032382f2d1263f712f8b43c/extensions/twitter-video-downloader) (MIT) and extended to save images.

## Local Installation

Requires [Raycast](https://www.raycast.com/) and Node.js 22.22 or newer.

```sh
git clone https://github.com/YunosukeYoshino/x-media-downloader.git
cd x-media-downloader
npm ci
npm run dev
```

`npm run dev` imports the extension into Raycast. It stays installed after you stop the dev server with `Ctrl+C`.

## Commands

- **Download Media**: paste a post URL (or type it after the command in root search) and press `⌘↵`. A post URL on the clipboard is filled in for you.
- **Download Media from Clipboard**: downloads the post URL on the clipboard straight away. Assign it a hotkey for one-keystroke downloads.

## Preferences

| Preference        | Default                |                                                               |
| ----------------- | ---------------------- | ------------------------------------------------------------- |
| Download Folder   | `~/Downloads`          | Where files are saved.                                        |
| Filename Template | `{username}_{tweetId}` | Placeholders: `{username}`, `{tweetId}`, `{index}`, `{date}`. |
| Media Types       | Images and Videos      | Or Images Only / Videos Only. GIFs count as videos.           |
| Multi-Media Posts | On                     | Save every item of a post instead of only the first.          |

Images are saved at original resolution. Existing files are never overwritten; duplicates get a ` (2)`, ` (3)` suffix.

## Development

```sh
npm test       # unit tests
npm run lint   # Raycast lint (ESLint, Prettier, manifest)
npm run build  # type check and build
```

The command sends the username and public post ID to the [vxTwitter](https://github.com/dylanpdx/BetterTwitFix) API to find the media. No X account or API token is required, and private or deleted posts can't be downloaded. Only download media you have permission to save.
