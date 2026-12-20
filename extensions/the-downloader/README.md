# The Downloader

Download videos, audio, image galleries and complete webpages from the web — straight from Raycast. Then chat with AI about any video, post or article.

![The Downloader — Download form](https://raw.githubusercontent.com/raycast/extensions/main/extensions/the-downloader/media/the-downloader-1.png)

The Downloader started as a fork of [Video Downloader](https://www.raycast.com/vimtor/video-downloader) by vimtor and its contributors — thank you.

## Commands

- **Download** — paste a URL, choose what to grab (video, audio, image, transcript, or webpage) and the quality, then download. A **playlist** link, or one tab of a channel (Videos, say), lists its videos, so you can pick the ones you want (by default up to 20 videos or 10 audio tracks per download, see [Responsible use](#responsible-use)); they go into a folder named after the playlist. **Video Numbers** takes videos by their place in the playlist, also ones the list doesn't show (`533-552`, `700`, or `600-` for the rest, within the same per-download limit). Downloading a playlist again skips the videos already saved and goes on with the next ones, so a long playlist comes down a part at a time; a private or removed video is skipped and counted in the toast instead of stopping the download. A post on Reddit, Imgur, Tumblr, Flickr, Pinterest or Instagram that is a video offers Video and Audio next to Image. **Clip** downloads only part of a video (`1:30-2:45`), **Audio Language** picks the soundtrack of a video that has several (YouTube's dubbed audio), and **Subtitles** puts a caption track inside the video or next to it as an `.srt` file. A webpage is saved as one self-contained `.html` file, or as **Markdown** — the article's text, links and images in a `.md` file with its title, source and date on top (the Copy as Markdown action copies that Markdown instead of saving it). With **Images** on, the page's images are saved into an `assets` folder beside the note, so it works offline; **Webpage: Markdown Folder** in preferences sends Markdown saves to a folder of their own, such as your Obsidian vault. With **Linked Files** on, the files a page links to on its own site (a paper's PDF, slides, archives, data) are downloaded into that `assets` folder too: the form lists them to choose from, and in a Markdown note the links then point at the copies. A live view follows the download: a progress ring, speed, time left and size, a download-speed chart, and the steps (prepare → video → audio → merge → saved), with the title, channel, format and folder alongside. Press Esc to go back to the form; the download keeps running and its toast keeps reporting progress. A link to a stream that is live right now is recorded instead, as video or audio (see [Live streams](#live-streams)).
- **Fast Download** — pass a URL as a command argument and download it instantly using your saved defaults — no form. Without a URL it takes the link in your clipboard, or the browser tab you're on (with the Raycast browser extension), so it works from a hotkey. A live stream is recorded from now, with **Stop and Save** on its toast. A deeplink does the same from Shortcuts or a script: `raycast://extensions/Stheno/the-downloader/fast-download?arguments=%7B%22url%22%3A%22https%3A%2F%2Fexample.com%2Fvideo%22%7D`.
- **Download Links** — queue several links at once, each as its own download with your saved defaults: the links in your clipboard, in the text selected in the frontmost app, in your browser's open tabs, or pasted into the search bar (see [Download Links](#download-links)). Also in the Download form as **Download Several Links…**.
- **Download History** — everything you've downloaded, grouped by day, with thumbnails, search and type filters. Downloads still running are listed first, under **Downloading**, with their progress, then the ones waiting their turn under **Queued** and the paused ones under **Paused** (see [Queue and pause](#queue-and-pause)); stop one there with **Stop Download**. A live recording is listed there too (`Recording · Title`, with the time and size recorded), with **Stop and Save** and **Discard Recording**. Open a file, reveal it in Finder or File Explorer, or download it again. Export the list as CSV or JSON, or remove the entries whose files are gone.
- **Menu Bar Downloads** (macOS) — your downloads in the menu bar: their progress next to the icon, Pause, Resume and Stop for each, and your latest files one click away (see [Menu Bar Downloads](#menu-bar-downloads)).
- **Check Tools** — every tool The Downloader uses, with its version, where it was found and whether it runs, and the download limits in force (also when a number typed in preferences couldn't be read). Reads a test link and copies diagnostics for a bug report.
- **Chat About Link** — paste a link and ask anything about it: a video (YouTube, TikTok, X, Vimeo…), a social post (Instagram, Reddit, Pinterest…) or any article. The Downloader loads its details and statistics and its text — a video's transcript with timestamps, a post's caption, an article's text — then answers, with clickable timestamps for videos; **Download a Moment** on an answer opens the Download form with that part of the video set as the clip. An article is read as Markdown, so the model sees its headings, lists, tables, code and links, along with the page's outline, tags, dates and structured data (a product's price and rating, a recipe's times, an event's date); a link to a text or Markdown file, such as a raw README, is read as it is. For a video the model also knows where viewers replayed it most. Suggested questions fit each kind of link. Chats are saved, so you can continue them later. Also available from the Download form, the preview, the live view and the history (macOS: ⌘⇧A; Windows: Ctrl+Shift+A). Articles are read without ever touching your local network (routers, `.local` and private addresses are refused), and in the page's own text encoding. When a page blocks apps, is gone or needs JavaScript, you can read the Internet Archive's saved copy instead (not for pages behind a login, a paywall or a legal block).

Before downloading, the form shows what yt-dlp found — channel, duration, views and the best quality — and each Quality choice lists the resolution and estimated size it will fetch. Choose **Preview Media** for a full preview with the description and every available format.

**Copy Media URL** (⌘⇧M; Windows: Ctrl+Shift+M) in the Download form copies the direct address of what a download of a single video would fetch with the form's current choice (Quality and Container, Exact Format, Audio, Audio Language): one URL, or two, one per line, when the site keeps video and audio apart at that quality. It is the site's own link to the stream, for a player or another tool. Many sites, YouTube among them, give links that stop working after a few hours and only work from the network that asked for them. It asks the site once, like reading the link's details, and downloads nothing: it isn't counted against the hourly YouTube limit and doesn't appear in Download History. During a YouTube cooldown it is refused, with the cooldown's own message. The URLs are copied concealed, so they are kept out of Raycast's Clipboard History. It isn't offered for playlists, galleries or webpages.

**Pick Items…** (⌘⇧I; Windows: Ctrl+Shift+I) in the Download form, for a gallery link downloaded as Image (a post with several pictures, an album), lists the gallery's files in a grid, numbered, with a preview of each picture (a video or another file shows an icon). Press Enter to select or deselect an item, and ⌘↵ to download only the selected ones; the download runs like any gallery download, with the same pauses and history entry. The list is one extra question to the site (two for a short link such as pin.it), asked only when you choose Pick Items and never retried; each preview is then loaded by Raycast straight from the site. The grid lists as many items as one run may save (**Limits: Gallery Files per Run**, 60 by default, or 100 with that limit off) and says when the gallery may hold more. A link that only leads to other galleries (a profile with boards) has no single items to pick, and a pick leaves out the galleries a post links to; **Download** takes those as before. Items are picked by their place in the gallery, so if the gallery changes between listing and download, the pick shifts with it.

## Widgets

If Raycast offers **Manage Widgets**, open it to add either widget to Root Search. Both use local data only. Some Windows versions of Raycast don't offer this command. If it's missing, use **Check Tools** for configured limits and **Download History** for saved files.

- **Download Limits** — what is left of the hourly YouTube limit, or how long a pause after a block still runs, and the per-run limits in force.
- **Download Stats** — files saved today, over the last seven calendar days and across Download History, with sizes when known. All counts use the latest 300 history entries. Running a playlist again without saving any new files doesn't add an entry.

## Background downloads

Every download keeps running after you leave the command or quit Raycast: video, audio and playlists, and image galleries, webpages, thumbnails and transcripts too. Open **Download History** to see how far each one is, or to stop it. Leaving the download view no longer stops a download; **Stop Download** does. On macOS, a notification says how a download you left ended: downloaded, cut short by the site, or failed (turn it off with **Advanced: Notify When Finished**). None comes for a download that ends while Download History is open, since it shows it.

Starting a download that is already running from the Download form opens the running one's view instead of starting a second copy; Fast Download says **Already Downloading**, and Raycast AI says the download is already running. A download whose worker was ended from outside, by a crash or a forced shutdown, shows up in Download History as failed, saying it stopped before it finished; **Download Again** opens it in the Download form to start it again.

## Queue and pause

Up to three downloads run at the same time; the next ones wait in a queue and start by themselves, oldest first, as a slot frees up. Change the number under **Limits: Downloads at Once** (1, 2, 3, 5 or No Limit; **No Limit** starts every download at once). **Advanced: Disable Download Limits** doesn't change it: it is how much runs on your Mac at once, not a site's limit. Live recordings aren't queued and don't take a slot: they have their own limit (see [Live streams](#live-streams)).

- **Where they show** — waiting downloads are listed under **Queued** in Download History (`Queued · 2 ahead`, `Queued · next`) and paused ones under **Paused** (`Paused · 61%`). A download's own view shows the same and offers the same actions, and Fast Download's toast says `Queued · 2 ahead` while its download waits.
- **Pause Download** pauses a running video, audio, playlist or gallery download, or holds any waiting download in the queue. A live recording can't be paused (it has **Stop and Save**), and neither can a webpage, thumbnail or transcript that is already running; while they wait, they can be held. **Pause All Downloads** pauses every download that can be, including one that joined the queue a moment ago, and holds the waiting ones first so that none of them starts in a slot a pause frees.
- **Resume Download** puts a paused download back in the queue, and it starts when a slot is free. **Resume All Downloads** does it for every paused one. A YouTube download isn't resumed while a YouTube cooldown runs; the toast says when to try again.
- **Start Now** starts a waiting download at once, past **Limits: Downloads at Once** and past a batch's one-at-a-time rule (see [Download Links](#download-links)). **Remove from Queue** takes a waiting one out without downloading anything.
- **What a pause keeps** — the partly downloaded file stays in your download folder (as `.part`), and the files a playlist or gallery already saved stay too. Resuming goes on from there instead of starting over. **Stop Download** on a paused download removes the partial file.
- **A crash is not a pause** — a download whose worker was ended from outside still ends as interrupted, as before.
- **With Raycast closed** — a download that finishes starts the next waiting one itself, so the queue keeps moving. After a restart of your Mac, the queue picks up again the next time you open a command of The Downloader; the downloads that were running at the restart are shown as interrupted, and paused ones stay paused.
- **A site that refuses a download** (a rate limit or a bot check) holds the rest of that site's queue: its waiting downloads move to **Paused** (`Paused · the site is refusing downloads`), so none of them starts into the block, while other sites' downloads go on. Downloads of that site that are already running go on. Resume the held ones later. Fast Download and Raycast AI say that the site is refusing downloads and that the download is held in Download History; they don't call it a pause of yours.

## Download Links

**Download Links** queues several links at once, each as its own download, built from your saved defaults as Fast Download builds one. It lists the links it finds in your clipboard and in the selected text (both picked, up to the cap below), and in your browser's open tabs (not picked; only with **Browser Extension Support** on and the Raycast browser extension). Links pasted into the search bar are listed too. Press Return to pick or unpick a link and ⌘↵ to download the picked ones; the dropdown downloads video links as in preferences, as video, or as audio only.

- **Up to 20 links per batch** — change it under **Limits: Links per Batch** (0 means no limit). A batch with more links than that isn't queued at all.
- **One at a time per site, within a batch** — the downloads of one batch for the same site run one after another, and each video waits a moment first, as a playlist's videos do. The rule holds within one batch only: two batches, or a batch and a download started elsewhere, can download from the same site at the same time, and **Start Now** starts a waiting download whatever the rule says. Downloads for different sites run side by side within **Limits: Downloads at Once**.
- **With Advanced: Disable Download Limits** on, there is no cap on links, no wait before each video and no one-at-a-time rule.
- **Single links only** — a playlist or channel link is listed but can't be picked (open it in **Download**), and neither can a Spotify link. A link that turns out to be a list downloads only its first video and says the list has more. A live stream isn't recorded from a batch.
- **The hourly YouTube limit still applies** — each YouTube video takes one download of the hour as it is queued. A link the limit refuses is left out (after a cooldown starts, every later YouTube link of the batch too), and the toast says how many were left out and why.
- **One notification** — on macOS, when the batch's last download has ended, one notification says how many were saved and how many failed, for example `Batch finished · 9 saved, 1 failed` (downloads you stopped aren't counted; with only stopped ones, none is posted). It follows **Advanced: Notify When Finished** as it was when the batch was queued, and isn't posted while you are looking at one of the batch's downloads. When nothing was left running to post it (the last download's process was ended from outside, or Download Links was closed while it was still queueing), the next command of The Downloader you open posts it, once; Download History posts none, since it shows the batch's downloads, and the batch counts as told. Ending the last download yourself in Download History or in its own view (**Remove from Queue**, **Stop Download** on a paused one) posts none: you see the outcome there.

## Menu Bar Downloads

**Menu Bar Downloads** shows your downloads in the macOS menu bar. It is for macOS only: Raycast has no menu bar commands on Windows.

- **Next to the icon** — the percentage only while exactly one download runs and nothing waits (`61%`; `1` while it prepares or finishes, and for a recording), otherwise how many downloads run or wait (`3`), and nothing while none does (paused ones aren't counted). Its tooltip says `2 downloading · 3 queued · 1 paused`. Turn off **Show Progress in Menu Bar** in the command's preferences for the icon alone, and turn on **Hide When Idle** to take the icon out of the menu bar while nothing downloads, waits or is paused.
- **The menu** — the downloads under **Downloading**, **Queued** and **Paused**, each with its status and, in its submenu, the actions Download History offers it: **Pause Download**, **Resume Download** (held back during a YouTube cooldown, as in Download History), **Start Now**, **Stop Download** or **Remove from Queue**. A live recording offers **Stop and Save** only, or **Cancel Waiting** while it waits for its stream; to discard one, use Download History, which asks first. **Pause All Downloads** and **Resume All Downloads** appear when they have something to do. A HUD says how an action ended, or that it is under way when it takes longer (pausing a download that doesn't answer can take 15 seconds).
- **Recent** — your last five finished downloads whose files are still there: click one to open it, or hold ⌥ and click to show it in Finder.
- **Fast Download from Clipboard**, **Download…**, **Download Links…** and **Open Download History** open those commands.
- **How fresh it is** — the item refreshes about every 10 seconds while Raycast's background refresh is on for the command (Raycast turns it on when you first open the command, and you can switch it off in the command's settings in Raycast). With it on, the other commands of The Downloader refresh the item at once when they start, pause, resume or stop a download (they stop about 40 seconds after you deactivate the command; a download you start or change before then can bring the item back), and a download that finishes reaches Download History, and the queue moves on, without opening a command. While the menu is open it follows the downloads every second.
- **Batch notifications** — the menu doesn't show how a batch of links went, so ending a batch's last download from the menu bar still posts the batch's notification (unless Download History is open, which shows it).

## Live streams

A link to a stream that is live right now (a YouTube live, say) is recorded rather than downloaded. In **Download** the form says the stream is live, offers Video and Audio, and its action is **Record Live Stream**; **Fast Download** starts the recording from now with your saved defaults. The recording runs in the background like any other download: it goes on after you leave the command or quit Raycast, and it shows under **Downloading** in Download History beside your other downloads. Its view shows the time recorded, the size and the bitrate instead of a percentage.

- **Stop and Save** ends the recording and keeps it: it is saved as a real file in your **Video: Container** (an MP4 plays in QuickTime) or, for audio, in your **Video: Audio Format**, with the title and link written into it. **Discard Recording** ends it and keeps nothing; it asks first.
- **From the Start** (Download form, YouTube and Twitch links) records from the beginning of the stream, as far back as the site keeps it, instead of from now.
- **A stream that hasn't started yet** can be waited for: the form says so, with the scheduled time when the site gives one, and its action is **Record When It Starts**. The job waits in Download History (`Waiting · Title`) and starts recording when the stream does; **Cancel Waiting** ends it. After 24 hours without a start it gives up.
- **Length limit** — a recording stops and is saved after 4 hours of recorded stream, so a stream that runs for months can't fill the disk. Change it under **Live: Maximum Recording Length** (1 to 12 hours). **No Limit** records until the stream ends or you stop it; the form then warns that it can fill the disk. A recording also stops and is saved when the disk gets close to full, and one doesn't start with less than 1 GB free.
- **One recording at a time** by default, a waiting one included; other downloads run beside it. Change it under **Limits: Live Recordings at Once**.
- Whatever ends a recording, what was recorded is kept: the stream ending, the length limit, a full disk, a stalled connection, or the worker being ended from outside (it is finished the next time you open a command, and says it was interrupted).

Not supported: a stream that has just ended and isn't a video yet (try again later), a live stream's transcript, recording through Raycast AI (`download-video` says to use the Download command), and live videos inside a playlist, which are skipped. A recording has no clip, SponsorBlock, subtitles or cover art.

## AI

Chat About Link works with the model you pick in its own preferences (**AI Engine**, under Chat About Link in Raycast Settings):

- **Raycast AI** — needs a paid Raycast plan (Pro or higher); answers use your AI Credits. Choose a model under **Raycast AI Model**.
- **Apple Intelligence** — free, on macOS 27 with Apple Intelligence turned on, through the built-in `fm` tool, on-device. Accept its terms once with `sudo fm license` in Terminal.
- **Ollama** — free and local. Set the model and context size in preferences.

Chat About Link's settings also set the **Answer Style** (Balanced, Short with a TL;DR first, or Detailed), the **Answer Language** (the question's own, or a fixed language) and **Custom Instructions** added to every answer.

**Automatic** uses Raycast AI when you have it, then Apple Intelligence, then a running Ollama. You can also switch engines from the dropdown in the chat. When a transcript or article is longer than the model's context, Chat About Link sends the passages that match the question, and reads summaries part by part so nothing is skipped.

In Raycast AI Chat, mention **@the-downloader** to read any link you give it as a source (`read-link`: a video's timestamped transcript, a post's caption or an article) or get its details and statistics (`get-link-info`), and to save what a link holds — each of these asks first and says where the file goes:

- `download-video` — a video, or only its audio as MP3, M4A, Opus, FLAC or WAV; also a video posted on Reddit, Imgur, Tumblr, Flickr, Pinterest or Instagram.
- `save-webpage` — a page or article as a Markdown note, regardless of **Webpage: Save Mode**. To save HTML, open **Download** and choose **Complete** or **Lightweight**.
- `download-images` — the images of a social post or a gallery.

A download asked for through Raycast AI runs like one from the Download command: with the same limits and pauses, and with your browser's login exactly where that command would use it (see [BROWSER_COOKIES.md](https://github.com/raycast/extensions/blob/main/extensions/the-downloader/BROWSER_COOKIES.md)). Reading a video for an answer uses no login. The extension also includes three Skills: **Summarize Link**, **Study Notes** and **Performance Check**.

Paste the link into AI Chat directly. The optional Recent Links mention is not registered in this cross-platform build. Browser-backed posts are read again rather than shared through the link cache. Post conversations are separated by browser profile. Open **Earlier Post Chats** in Chat About Link to read or copy conversations saved before profile separation. They are never added to a new chat. **Delete All Chats** clears all profiles and earlier conversations.

Privacy: when `read-link` or `get-link-info` can't read an article (it blocks apps, is gone or needs JavaScript), they look up its saved copy on the Internet Archive automatically, which sends the link to archive.org. Saving or copying a webpage as Markdown does the same when the page blocks apps or is gone. In Chat About Link that only happens when you choose **Read Archived Copy**.

## What you need

The Downloader drives a few command-line tools:

- **yt-dlp** — videos and audio
- **Deno** — JavaScript runtime used by yt-dlp
- **ffmpeg** (with **ffprobe**) — audio extraction and format conversion
- **gallery-dl** — image galleries
- **monolith** — complete webpages saved as a single HTML file

When a download needs a missing tool, The Downloader checks for Homebrew on macOS or WinGet on Windows first. If you already have the tool, you can set its path in extension preferences instead. **Check Tools** shows which tools and package manager Raycast can find.

- **Apple silicon:** Choose **Download Homebrew Installer**, open the downloaded `Homebrew.pkg` and follow the macOS installer. On Intel Macs, **Open Homebrew Installation Guide** takes you to the Homebrew website instead.
- **Windows:** If WinGet is missing, choose **Get App Installer** to install or update Microsoft's App Installer.

Return to The Downloader and choose **Check Again**. Review the packages, then press Return to install them. If several are missing, you can also install just the first one. FFmpeg includes ffprobe, so it only needs one installation. **Check Tools** also offers **Install All Missing Tools**, including optional tools. Installing tools does not start a download.

**Check Tools** checks your download folder and any separate Markdown folder. Before saving, the extension checks folder access and available space where the drive reports it. Single videos can also be checked against an estimated size. Estimates do not include all temporary files. Reconnect a missing drive or change the folder in preferences. Download History lets you download a missing item again.

If you prefer to install the tools yourself on macOS with Homebrew:

```bash
brew install yt-dlp ffmpeg gallery-dl deno monolith
```

## Video options

In the extension's preferences:

- **Video: Audio Format** — MP3, M4A, Opus, FLAC or WAV.
- **Video: Metadata** — write the title, channel, date and chapters into the file, with the thumbnail as cover art.
- **Video: SponsorBlock** — cut sponsors out of YouTube downloads, or also self-promotion, intros and outros, using [SponsorBlock](https://sponsor.ajay.app)'s community data (yt-dlp asks its server about the video). The Download form has the same choice for one download.
- **Video: Browser Cookies** — use your browser's login for videos that need one (a video on an image gallery site, such as an Instagram reel, uses **Cookies from Browser** without it). See [BROWSER_COOKIES.md](https://github.com/raycast/extensions/blob/main/extensions/the-downloader/BROWSER_COOKIES.md).
- **Video: File Name** — how video and audio files are named. The default, `{title} ({id})`, names them as before. Tokens: `{title}`, `{id}`, `{uploader}` (or the channel), `{date}` (the upload date, `2026-12-20`), `{site}` (`youtube.com`), `{resolution}` (`1080p`; nothing for audio). A template must contain `{title}` or `{id}`, the two every video has. Everything else you type is kept as text, for example `{uploader} - {title} [{date}]`. A token the site doesn't give is left out, and with it the separator or the `[ ]` next to it; round brackets stay (`{title} ({uploader})` without an uploader ends in `()`), since yt-dlp can't take them out. Without `{id}`, two videos with the same title get the same name and the second is skipped as already downloaded. It names single videos and audio files (Download, Fast Download, Download Links, the AI tool), clips and dubbed soundtracks (their times or language are still added), a playlist's videos (after their number, and always ending with the id in brackets, ` (dQw4w9WgXcQ)`: it is added unless the template already ends with `({id})`, so a template such as `{id} - {title}` shows the id twice there; this is how a playlist downloaded again still skips the videos it saved) and live recordings (their start time is still added). Galleries, webpages, transcripts and thumbnails keep their own names. A template that can't be used (an unknown token, a `/` or `\`, neither `{title}` nor `{id}`, or so much text that the title has no room) falls back to the default, and **Check Tools** shows the text it couldn't use. Characters Windows doesn't allow in names and a leading dot are left out, and long titles are cut so a name stays within the file system's limit. With a template of your own and **Video: Metadata** on, for a file type that can carry a cover, a folder named `.the-downloader-…` appears in the download folder while the download runs or is paused, so the cover image fetched for it can never take the name of a picture of yours, and it is removed when the download ends; in a download folder whose path has a `$`, a leading `~`, spaces at its start or end, or (on Windows) a `%`, and in a drive's root, the cover is left out instead.

### yt-dlp's configuration file

The Downloader ignores yt-dlp's own configuration file (`yt-dlp.conf`, `~/.config/yt-dlp/config` and the other places yt-dlp looks) and uses only its own settings, so a download behaves the same on every computer. Turn on **Advanced: Use yt-dlp Config File** to let yt-dlp read it for every run: downloads, live recordings, link details, playlists, thumbnails, transcripts, media URLs and Check Tools' test link. Options in the file that change where files go, how they are named or which format is taken (`-o`, `-P`, `--restrict-filenames`, `-f`, `--no-part`, …) can break downloads here, or make The Downloader lose track of the file it saved. gallery-dl's configuration is not affected: it is still read, since that is where its logins live. **Check Tools** shows whether the file is used.

## Supported sites

See [SUPPORTED_SITES.md](https://github.com/raycast/extensions/blob/main/extensions/the-downloader/SUPPORTED_SITES.md).

## Login-gated galleries

To download from sites that require a login, point the extension at a browser you're already signed into. See [BROWSER_COOKIES.md](https://github.com/raycast/extensions/blob/main/extensions/the-downloader/BROWSER_COOKIES.md).

## Responsible use

The Downloader is for content you have the right to save: your own uploads, public-domain and openly licensed work, and anything its owner lets you download. Whether a download is allowed by the site's terms and by the copyright law where you live is yours to check.

The Downloader does not remove DRM; a protected video says it can't be downloaded. It does not download from Spotify either: a Spotify link is refused.

To protect your account and stay polite to servers, downloads are paced and capped by default: playlists take up to 20 videos (10 for audio) with short pauses between items, a whole channel isn't downloaded at once (one of its tabs works like a playlist), galleries take up to 60 files per run, and YouTube downloads follow an automatic per-hour safety limit (30 videos/hour for guest sessions, 60 videos/hour when signed in via **Video: Browser Cookies**, with an automatic cooldown if YouTube asks to slow down). A playlist left to download by itself takes the per-download limit, or what is left of the hourly YouTube limit when that is less; for a YouTube link the Download form shows how much of the hour is left. A live recording counts as one download of that hour, however long it runs; one recording runs at a time, and a wait for a stream that hasn't started checks the page at most every five minutes, and hourly while the start is far off. **Download Links** takes up to 20 single links per batch and only the links you give it: it doesn't read pages for more links, doesn't take playlists or channels, takes one video from a link that turns out to be a list, runs one link per site at a time with the same pauses, counts each YouTube link toward the hour, and holds a site's remaining downloads when that site refuses one. You can change each number under **Limits: …** in preferences (0 means no limit), or turn every limit, cooldown and pause off with **Advanced: Disable Download Limits** (that lifts the links per batch and the one-per-site rule too, but not **Limits: Downloads at Once**, which has its own No Limit). Both are at your own risk and not recommended: you are responsible for any consequences, such as IP rate limits, temporary YouTube account blocks across your devices, or breaking a site's terms. Mass downloading, such as whole channels or scraping a site, is not recommended and not what The Downloader is for.

If you are a rights holder or site owner with a concern about how The Downloader handles your content or service, please open an issue in [raycast/extensions](https://github.com/raycast/extensions/issues) mentioning `the-downloader`.
