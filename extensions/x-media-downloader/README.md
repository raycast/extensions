# X Media Downloader

Raycast extension that downloads the images, videos and GIFs of an X (Twitter) post. Forked from [twitter-video-downloader](https://github.com/raycast/extensions/tree/c4e0f79975a011e16032382f2d1263f712f8b43c/extensions/twitter-video-downloader) (MIT) and extended to save images.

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

## Limitations

The command sends the username and public post ID to the [vxTwitter](https://github.com/dylanpdx/BetterTwitFix) API to find the media. No X account or API token is required, and private or deleted posts can't be downloaded. Only download media you have permission to save.

<details>
<summary>MIT license and attribution</summary>

Copyright (c) 2023 kaanrkaraman

Copyright (c) 2026 Yunosuke Yoshino

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

</details>
