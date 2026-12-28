# Video Downloader

> Download videos from YouTube, 𝕏, Twitch, Instagram, Bilibili and more using yt-dlp CLI

![Video Downloader](media/video-downloader.png)

## Features

- **Download from anywhere yt-dlp supports** — paste a URL, pick a format, and download. Audio-only formats (MP3, M4A, and more) are included, and the download action and progress toasts say "audio" instead of "video" when you pick one.
- **Auto-fill the URL** — optionally load the link from your clipboard, selected text, or the active browser tab (see preferences).
- **Use your browser's cookies** — work around auth-protected media, age restrictions, and "Bad guest token" rate-limit errors on X/Twitter by passing your logged-in browser's cookies (see the _Use Cookies from Browser_ preference).
- **Download several videos** — the Download Batch command takes a list of links, or any text with links in it, and downloads them in the background, three at a time, up to 100 per batch.
- **Pick from a playlist** — for a playlist link, _Choose Videos…_ lists its videos so you can tick the ones you want, and saves them in a folder named for the playlist.
- **Background downloads** — after you start a download, close or quit Raycast and `yt-dlp` keeps running. Open the **Download History** command to see progress, cancel, open the file, or copy the path.
- **Widgets** — add **Recent Downloads** and **Downloads in Progress** to Raycast's root search to open finished files and watch running downloads.
- **Convert a download** — _Convert with Media Converter_ in Download History opens the file in the [Media Converter](https://www.raycast.com/leandro.maia/media-converter) extension.
- **Recover from hiccups** — transient failures show a _Try Again_ action (⌘R) and a _Copy Logs_ action, plus a one-key jump to update yt-dlp and ffmpeg.
- **Download subtitles** — save a video's subtitles as an `.srt` file beside the video, written or auto-generated, in any language the site offers. Use the Download Subtitles action in Download Video or Download History, or turn on Subtitles to save them with every download.
- **Extract transcripts** — ask `@video-downloader` for a video's transcript as plain text, in any language it has.
- **AI tools** — `@video-downloader` can download a video or extract a transcript from a chat command.

## Installation

To use this extension, you must have `yt-dlp` and `ffmpeg` installed on your machine.

The easiest way to install this is using [Homebrew](https://brew.sh/). After you have Homebrew installed, run the
following command in your terminal:

```bash
brew install yt-dlp ffmpeg
```

Depending on your macOS version, the package might be located in a different path than the one set by the extension. To
check where `ffmpeg` was installed, run:

```bash
which ffmpeg
```

Then, update the path in the extension preferences to match the output of the above command.

You'll also need `ffprobe`, which is usually installed with `ffmpeg`. Just run `which ffprobe` and update the path
accordingly.

### Optional: On-Device Transcription (Apple Silicon, macOS 14+)

For videos without usable captions in the requested language, install the [Desert Ant CLI](https://github.com/Desert-Ant-Labs/desert-ant-cli):

```bash
brew install desert-ant-labs/tap/desertant
```

Enable **Use Voz when subtitles are unavailable** in extension preferences. Extract Video Transcript tries regular and automatic captions first. If neither produces text and the CLI is installed, the extension downloads audio and runs Voz locally. The first run downloads and caches the model. Temporary audio and subtitles are removed after the request. When used in Raycast AI, the resulting text is returned to the chat.

Voz transcribes the spoken language, not a translation into the requested subtitle language. Without the CLI, subtitle extraction still works and no fallback audio is downloaded.

## Windows Beta

### Install yt-dlp

Use the built-in Windows package manager, `winget`, or alternatives like Scoop or Chocolatey. `yt-dlp` includes `ffmpeg` and `ffprobe` binaries.

```bash
winget install --id=yt-dlp.yt-dlp -e
```

### Update Extension Preferences (Optional)

Extension will detect the paths automatically. But you can Copy the paths from the below commands and set them in the extension's preferences.

After installation, open a new terminal and run the following commands to find the paths for `yt-dlp`, `ffmpeg`, and `ffprobe`:

```powershell
(Get-Command yt-dlp).Source
(Get-Command ffmpeg).Source
(Get-Command ffprobe).Source
```

## Supported Sites

See <https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md>.

## **FAQs**

### **Is there a YouTube downloader that actually works?**

Yes, Raycast's Video Downloader is consistently updated to ensure reliable functionality.

<!--
### **Can I download clips from YouTube?**

Absolutely\! Our extension supports downloading full videos, clips, and even YouTube Shorts.
-->

### **How do I download a YouTube video with a manipulated URL?**

Our downloader handles various URL formats. Just paste the link, and we'll take care of the rest.

### **Why does an X/Twitter link fail with "Bad guest token"?**

X rate-limits anonymous access, which can intermittently fail. Set the _Use Cookies from Browser_ preference to the browser you're signed in to X with, and the download will use your logged-in session. The _Try Again_ action also clears most transient failures, and _Update Libraries_ keeps yt-dlp current.

### **Can I download a whole playlist?**

Yes. Paste a playlist link, or a link to a video inside a playlist, into Download Video and choose _Choose Videos…_. Or paste it into Download Batch, which opens the same list. You get the playlist's videos, up to the first 500, ticked and ready: search by title, untick what you don't want, pick a quality in the dropdown and press ⌘↵ to download, or choose **Download All** from the Actions panel. Videos already in the playlist's folder are tagged _Downloaded_ and start unticked. Videos that are private, deleted or live are listed but can't be ticked.

A link to one video inside a playlist starts with only that video ticked. Download Video itself always downloads just the video shown.

One batch downloads at most 100 videos. If you tick more, the first 100 download, and the rest stay ticked so you can press ⌘↵ again for the next ones. If you paste more than 100 single links into Download Batch, the links that didn't start stay in the form for the next batch.

### **Where do a playlist's videos go?**

Into a folder named for the playlist, inside your download folder, such as `~/Downloads/Road Trip Mix/`. A post with several videos gets a folder of its own too. A playlist with no name goes in `Playlist`, or `Playlist-1` and so on when that folder holds something else; downloading the same playlist again uses its folder. Videos from other links are saved in the download folder itself.

### **How do I retry or cancel a batch?**

After a batch starts, Download History opens on it. When every video has finished, _Retry Failed Downloads_ restarts the ones that failed. _Cancel All Downloads_ stops every running and waiting download after you confirm; finished files stay. _Show All Downloads_ brings back the rest of the list.

### **Does the extension use my yt-dlp config file?**

Not by default. The extension sets its own download folder, file names and subtitle options, and a yt-dlp config file can change any of them. Turn on the _Use yt-dlp Config File_ preference to apply your config, such as a proxy or a rate limit. Settings in it that change where or how files are saved may then put files somewhere the extension doesn't expect.
