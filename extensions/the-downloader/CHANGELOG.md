# The Downloader Changelog

## [Images in Posts] - {PR_MERGE_DATE}

- **Followed Channels** — a new command: follow a YouTube channel or playlist, a TikTok or SoundCloud profile, or a podcast, and what is new is downloaded by itself into a folder of its own, as video or audio, with a notification. Raycast looks for it in the background once you have run Check Followed Channels. In Download, a channel or playlist link has Follow This Channel… among its actions.
- **Whole channels** — Followed Channels also downloads everything a channel has, once or before following it: one video at a time, within the hourly YouTube limit, going on by itself after a restart.
- **Search Library** — a new command that finds any word said in the videos and recordings you downloaded, or written in the pages and notes you saved, and plays the file from that moment. Ask AI About This answers a question from all of it, with links to the moments, and Raycast AI has `search-library`. Turn it on with Library: Make Downloads Searchable; what you downloaded before can be added too. The text stays on your computer.
- **Transcripts without captions on Windows** — Transcript: Transcribe Locally Without Captions now works on Windows, with Whisper, which downloads itself on first use (0.6 GB, or 1.3 GB with an NVIDIA graphics card, which it then uses). Nothing you transcribe leaves your PC.
- **Reels and videos without captions in the chat** — with the same preference on, Chat About Link and `read-link` know what is said in an Instagram reel, a TikTok or a video without captions, on Windows and on Macs with Apple Silicon.
- **Notifications on Windows** — a download you left, a batch of links and a followed channel now say how they ended there too, as on macOS (Advanced: Notify When Finished).
- **Finds what a post really has** — a post on X, TikTok, Facebook or Bilibili, and a page on any site gallery-dl knows (Bluesky, Behance, Wallhaven…), is now checked for images before Download offers its file types. A post with only pictures offers Image, not a video that isn't there; one with both offers both. The form says how many images it found. The check needs gallery-dl.
- **Everywhere else too** — Fast Download, Download Links and Raycast AI's `download-images` save the images of such a post instead of failing on a missing video or saving the page. Download Links checks the links you pick while they are listed and shows what each one holds (`7 Images`, `Video`, `No Media Found`); the rest are checked when their turn comes.
- **Videos on more sites** — a page that is a video or a track on a site yt-dlp knows by name (TED, Loom, Bandcamp, 9GAG, PeerTube…) now starts on Video or Audio in Download, and Fast Download and Download Links save the video instead of the page. An article with a video in it is still saved as the page. Facebook, Dailymotion and Bilibili short links are taken as videos.
- **Whole X profiles** — a link to an account on X, or to its media, likes or replies, is downloaded with gallery-dl as images and videos, also with Pick Items. X shows a profile only to someone signed in, so it needs **Cookies from Browser**. As with any gallery, one run saves up to **Limits: Gallery Files per Run**.
- **Transcripts of TED talks and Loom recordings** — Chat About Link and `read-link` read what is said, with timestamps, instead of the page's short description. Download offers Transcript for a Loom recording too. When yt-dlp can't read the video, the page is read as before.
- **Clearer message** — a post without a video says so and points to Image.
- **Playable Instagram videos** — with **Video: Container** set to MP4, Instagram posts and reels download as H.264 again, not as VP9 inside an MP4, which QuickTime can't play. A TikTok downloads as H.264 too, not as HEVC, which Windows can't play without an extension; TikTok's larger HEVC versions are there with **Preferred Codec** set to HEVC in Download. A quality of 1080p or lower no longer makes a reel fail.
- **Quality of vertical videos** — 1080p, 720p and 480p now count the shorter side, as sites do: a Short or a TikTok at 720p is 720×1280, no longer a smaller version. When a site has nothing within the chosen quality, its smallest version is downloaded instead of failing, and the form says so (`480p · 720p min`).
- **Asks sites as you** — with **Cookies from Browser** set, a page you save, copy as Markdown or open in Chat About Link is read as you see it, signed in where your browser is, with its images and linked files. A direct file and a video are asked for without your login first, and with it once the site keeps them from guests, also with **Video: Browser Cookies** off. Each site gets only its own cookies, and Raycast AI still reads pages and videos without them. On Windows this needs Firefox, Zen, Floorp or LibreWolf: Chrome doesn't let other apps read its cookies there, and the error now says so.
- **Pages that turned The Downloader away** — Medium, Fandom, The Guardian and others can be read and saved: a site that refuses is asked the way Firefox connects, through yt-dlp, and then under The Downloader's own name, which Wikipedia answers. Images a site gives only to its own pages are saved too. Some sites still refuse any app, or do after a few pages in a row.
- **One download after another** — once a download has started, Download takes the next link right away and starts it beside the first; before, a second one was silently ignored. Pressing Enter while the link is still being checked now starts the download by itself when the check is done, with the options the form shows by then. Fast Download can be stopped while it checks a link.
- **Better page text** — a GitHub README keeps its headings, and Wikipedia articles keep all of theirs. Tables with merged cells keep their columns, nested lists their levels, and exponents and footnote marks no longer run into the number before them. Pages in older Central and Western European encodings are read with the right letters, data tables are no longer dropped, and a Tumblr post keeps its formatting.
- **Sturdier downloads** — a download survives the computer going to sleep instead of being ended as stuck when it wakes. On Windows, files can be saved to exFAT and FAT32 drives, and a slow start no longer makes a download look dead. Stopping a playlist never removes a video that is already saved, and files saved with a page stay when the note itself can't be changed.
- **Fixes** — Download no longer crashes when a needed tool is missing. A page saved as HTML keeps accented letters in its file name. Download says when SoundCloud offers only a preview of a track. Very long links are accepted, Auto Load takes only text that is a link, a chat answer the local model had to cut off says so, and `read-link` accepts language codes such as `es-419`.

## [Download Options] - {PR_MERGE_DATE}

- **Save Live Video** — save numbered videos every 5, 10, 15, 30 or 60 minutes while recording. Stop and Save keeps the last part. The recording length limit now also offers 5 hours.
- **Preferred Codec** — prefer H.264, HEVC, VP9 or AV1 within the quality limit, with automatic fallback. Estimates and Copy Media URL use the same preference.
- **Gallery Media** — download or pick only images or only videos from the first files in a gallery, keeping their original positions and the listing limit.
- **Save as GIF** — turn a single video or a section picked with **Clip** into a silent loop in Download. The conversion runs locally in the background and can be paused or stopped.

## [Local Transcripts] - {PR_MERGE_DATE}

- **Transcripts without captions** — with the new preference Transcript: Transcribe Locally Without Captions on, Download's Transcript transcribes a video that has no captions at all on your Mac, from its audio, with the third-party tool desertant (`brew install desert-ant-labs/tap/desertant`, which you install yourself; Download offers Copy Install Command when it is missing). Apple Silicon Macs only; elsewhere the preference does nothing.
- **What it costs** — one download of the video's smallest audio track (the original soundtrack when the site says which one it is), counted against the YouTube hourly limit and held back by a YouTube cooldown like any audio download. The first use downloads a speech model of about 700 MB. The audio and the text stay on the Mac; the tool asks its maker for a license about once a month, sending a random install id.
- **Length cap** — Transcript: Longest Video Transcribed Locally (4 hours by default; 1, 2, 8 hours or No Limit). A longer video, or one of unknown length, is not transcribed, and nothing is downloaded for it.
- **What you get** — a text file like any transcript, one sentence per line, under a line that says it was transcribed on this Mac from the audio; Download History shows `Plain text · transcribed locally`. The audio is removed whatever happens. Chat About Link, the AI tools, Fast Download and videos with captions work as before.
- **Check Tools** lists desertant as optional on Apple Silicon, with its version and whether its speech model is downloaded.

## [Direct Files] - {PR_MERGE_DATE}

- **Direct files** — a link straight to a file (a PDF, an archive, a disk image or installer, a video or audio file, a picture, a font, a data file…) is now downloaded as that file by The Downloader itself, in the background and in the queue like any download, instead of being saved as a webpage. Download offers **File** for it (and Video and Audio for a video or audio file); a page link offers File last, for a page that turns out to be a file. Fast Download and Download Links take such links too, and save a link that turns out to be a page about the file (a repository's file view, a wiki's file page) as a webpage, as before; the form offers Website for it. No extra tool is needed.
- **Pause, resume and lost connections** — a file download can be paused and resumed: it goes on from the partial `.part` file, checked against the file's version, and starts over when the file changed. A lost connection is resumed by itself after a few waits; when it stays lost, what arrived is kept and the download shows as **Paused · the connection was lost**, to resume from Download History.
- **Numbered ranges** — `file[001-025].zip` in Download, Fast Download or Download Links is listed in Download Links as its files to pick, at most as many as one batch takes (20 by default, 100 with that limit off).
- **Safe by default** — local and private addresses are refused, a file never replaces one that is there, a site that refuses downloads (HTTP 429) holds that site's queue, and every file is marked as downloaded from the internet, as a browser marks it. No AI tool downloads files.
- **Markdown mode** — a link that isn't a web page now says that File in Download saves it as a file.

## [Pick Gallery Items] - {PR_MERGE_DATE}

- **Pick Items** — a new action in the Download form (⌘⇧I) for a gallery link downloaded as Image. It lists the gallery's files in a grid with previews; Enter selects an item, ⌘↵ downloads only the selected ones, as a normal gallery download with the same pauses and history. The list costs one extra question to the site, asked only when you choose Pick Items, and the previews are loaded from the site by Raycast. It lists up to Limits: Gallery Files per Run (60 by default; 100 with that limit off). A link that only leads to other galleries has nothing to pick, and a pick leaves out galleries a post links to; Download still takes them.

## [File Names, Media URL and yt-dlp Config] - {PR_MERGE_DATE}

- **File names** — a new preference, Video: File Name, sets how video and audio files are named, with the tokens `{title}`, `{id}`, `{uploader}`, `{date}`, `{site}` and `{resolution}`. The default, `{title} ({id})`, names files exactly as before. A template must contain `{title}` or `{id}`. It applies to single downloads, clips and dubbed soundtracks, a playlist's videos (whose names always end with the id in brackets, so a playlist downloaded again still skips what it saved) and live recordings. With a template of your own, the cover image Video: Metadata embeds is fetched in a `.the-downloader-…` folder of the download's own, removed when the download ends, so it can never replace a picture of yours. A template that can't be used falls back to the default, and Check Tools says why.
- **Copy Media URL** — a new action in the Download form (⌘⇧M) that copies the direct URL of what a download of a single video would fetch with the form's current choice: one URL, or two when video and audio are separate. Nothing is downloaded or counted, and the URLs go only to the clipboard, concealed, so Clipboard History doesn't keep them.
- **yt-dlp's configuration file is now ignored** — The Downloader runs yt-dlp with `--ignore-config`, so options in your own `yt-dlp.conf` or `~/.config/yt-dlp/config` no longer apply to its downloads, recordings, link details, playlists, thumbnails or transcripts. If you relied on them, turn on the new Advanced: Use yt-dlp Config File; options there that change file names, folders or formats can break downloads. gallery-dl's configuration is still read. Check Tools shows which applies.

## [Menu Bar Downloads] - {PR_MERGE_DATE}

- **Menu Bar Downloads** — a new command for macOS that shows your downloads in the menu bar: the percentage of the one download running, or how many run and wait, next to the icon, and how many download, wait and are paused in its tooltip. Its menu lists them under Downloading, Queued and Paused, each with the actions Download History offers it (Pause, Resume, Start Now, Stop or Remove from Queue; Stop and Save for a live recording), then Pause All and Resume All, your last five finished files (⌥ shows one in Finder), and Fast Download from Clipboard, Download, Download Links and Download History. A HUD says how each action went.
- **Preferences** — Hide When Idle takes the icon away while nothing downloads, waits or is paused; Show Progress in Menu Bar off leaves the icon alone.
- **Refresh** — the item refreshes about every 10 seconds while Raycast's background refresh is on for the command, and at once when another command of The Downloader starts, pauses, resumes or stops a download. With it on, a finished download reaches Download History without opening a command. Menu bar commands don't exist on Windows; nothing else changes there.
- **Download History counts as seeing** — a download or a batch of links that ends while Download History is open gets no notification, also when the menu bar or another command settles it first.

## [Queue, Pause and Batch Links] - {PR_MERGE_DATE}

- **Queue** — up to three downloads run at once; the others wait and start by themselves, oldest first, also with Raycast closed. Change the number under Limits: Downloads at Once (1, 2, 3, 5 or No Limit). Live recordings aren't queued and don't take a slot. Download History lists waiting downloads under Queued and paused ones under Paused, with Start Now and Remove from Queue.
- **Pause and resume** — Pause Download stops a running video, audio, playlist or gallery download and keeps what it has so far; Resume Download goes on from there instead of starting over. A waiting download of any kind but a recording can be held in the queue. Pause All Downloads pauses every download that can be paused, including one that joined the queue a moment ago; Resume All Downloads resumes every paused one. Stop Download on a paused download removes its partial file. A download ended by a crash still ends as interrupted.
- **A blocked site holds its queue** — when a site refuses a download (a rate limit or a bot check), that site's waiting downloads are paused instead of starting into the block, and other sites' downloads go on.
- **Download Links** — a new command that queues several links at once from the clipboard, the selected text, the browser's open tabs or the search bar, each as its own download with your saved defaults. Up to 20 links per batch (Limits: Links per Batch), one at a time per site with short pauses, each YouTube link counted toward the hourly limit. Playlists, channels and Spotify links aren't taken, and a link that turns out to be a list gives only its first video. One notification when the batch ends. Also in the Download form as Download Several Links….

## [Live Stream Recording] - {PR_MERGE_DATE}

- **Record a live stream** — a link to a stream that is live right now is recorded instead of refused, as video or audio: Record Live Stream in Download, or Fast Download, which records from now. The recording runs in the background like any download, after you leave the command or quit Raycast, and shows under Downloading in Download History beside other downloads, with the time, size and bitrate recorded.
- **Stop and Save or Discard Recording** — Stop and Save keeps what was recorded as a real file in your container (MP4, MKV or WebM) or audio format, with the title and link inside; Discard Recording keeps nothing and asks first. Whatever else ends a recording (the stream ending, the length limit, a full disk, a stalled connection, a worker ended from outside), what was recorded is saved and the history says why it stopped.
- **From the Start** — on YouTube and Twitch, the Download form can record a stream from its beginning, as far back as the site keeps it.
- **Waiting for a stream** — a stream that hasn't started offers Record When It Starts, with the scheduled time when the site gives one. The job waits in Download History and records once the stream starts; it gives up after 24 hours.
- **Limits** — a recording stops and is saved after 4 hours of recorded stream; change it under Live: Maximum Recording Length, where No Limit comes with a warning that it can fill the disk. One recording runs at a time, a waiting one included (Limits: Live Recordings at Once). A recording counts as one download of the hourly YouTube limit.
- Still refused, each with its own message: a stream that has just ended, a live stream's transcript, and recording through Raycast AI (`download-video` says to use Download). A playlist still skips its live videos.

## [Background Galleries and Webpages] - {PR_MERGE_DATE}

- Gallery downloads, webpage saves (HTML and Markdown, with linked files), thumbnails and transcripts now run in the background too: they keep going after you leave the command or quit Raycast, show up under Downloading in Download History, and stop only with Stop Download.
- The `download-images` and `save-webpage` AI tools use the same background worker.
- Leaving the Download form or opening another command no longer asks to stop a running download.

## [Background Downloads] - {PR_MERGE_DATE}

- **Downloads keep running** — video, audio and playlist downloads continue after you leave the command or quit Raycast. Leaving the download view no longer stops them; Stop Download does.
- **Download History** — running downloads are listed first, under Downloading, with their progress and a Stop Download action. Opening one shows the full download view.
- **Notification** — on macOS, a notification says how a download you left ended: downloaded, cut short by the site, or failed. Turn it off with Advanced: Notify When Finished.
- **Limits** — a download that finishes while Raycast is closed is added to Download History and counted toward the hourly YouTube limit at the time it finished.
- Starting a download that is already running from Download or Fast Download says "Already Downloading" instead of saving a second copy.

## [Adjustable Limits, Video Numbers and Gallery Videos] - 2026-12-14

- **Troubleshooting** — Check Tools distinguishes timeouts from launch and exit errors and offers a retry. Automatic and manual Ollama selection check the configured chat model. Fast Download explains when it can't verify a playlist limit and offers to reopen the link in Download.
- **Windows compatibility** — omit the optional Recent Links mention registration from the shared manifest, request UTF-8 output from yt-dlp, check folder permissions with a temporary file and recognize FFmpeg snapshot versions. Unsupported AI choices now require an explicit engine selection. Browser-backed post reads bypass the shared cache. Earlier post chats remain accessible in a separate read-only archive. Delete All Chats includes every profile and the archive.
- **Setup and recovery** — install the required packages together or one at a time. Check Tools offers installation, updates and folder checks. Downloads check the destination and available space before saving. History flags missing folders as well as files.
- **Chat and browser help** — videos without transcripts offer questions about the available details instead of quotes. Ollama setup distinguishes local and remote servers. A missing browser profile, a locked cookie database and a temporary site block have different recovery steps.
- **First-time setup** — when a tool is missing, The Downloader checks for Homebrew or WinGet before offering to install it. Get the official Homebrew installer on Apple silicon, open the Homebrew guide on Intel Macs, or get App Installer on Windows, then choose **Check Again**. Check Tools also shows whether the package manager was found.
- **Adjustable download limits** — the hourly YouTube limit (guest and signed in), the playlist cap for videos and for audio, and the gallery cap are now numbers in preferences (**Limits: …**), and their defaults are doubled: 30 YouTube videos an hour as a guest and 60 signed in, 20 videos or 10 audio tracks per playlist download, 60 files per gallery; 0 means no limit, and text that isn't a whole number keeps the default. Changing them is at your own risk and not recommended: you are responsible for any consequences, and mass downloading is not recommended. **Advanced: Disable Download Limits** still turns everything off, cooldowns and pauses included. A playlist left to download by itself takes its per-run limit, or what is left of the hourly YouTube limit when that is less, in Download and in Fast Download. For a YouTube link the Download form shows how much of the hour is left, and Check Tools lists the limits in force, also when a number in preferences couldn't be read.
- **Video Numbers** — under a playlist's Videos picker, type the videos you want by their place in the playlist (`533-552`, `700`, or `600-` for the rest), also ones the list doesn't show. Videos says what will download, and the per-run limit applies.
- **Playlists resume** — a playlist downloaded again skips the videos already saved (also after Stop or a failure) and goes on with the next ones, so a playlist longer than the per-run limit comes down a part at a time; it stops at once when the site rate-limits or asks for a bot check. A rate limit or a bot check is reported as one, without advice to sign in.
- **Raycast AI can save what a link holds** — two new tools next to `download-video`: `save-webpage` saves a page or article as a Markdown note (for HTML, use the Download command), and `download-images` downloads a post's or gallery's images. `download-video` now also takes a video posted on Reddit, Imgur, Tumblr, Flickr, Pinterest or Instagram. Each asks first, keeps the limits and pauses of the Download command, and uses your browser's login where that command would (before, a download through Raycast AI never did). A link given as a source is read with `read-link` before the answer.
- **Widgets** — on Raycast hosts with Manage Widgets, add Download Limits (what is left of the hourly YouTube limit, and the per-run limits) and Download Stats (files downloaded today, in the last 7 days and in the history), both read from this computer only.
- **Private videos** — a private or removed first video no longer makes the form treat the playlist as one video; private and removed videos are skipped and counted in the toast.
- **Instagram reels and gallery videos** — reels download as video with yt-dlp. In Download, a Reddit, Imgur, Tumblr, Flickr, Pinterest or Instagram post that is a video offers Video (preselected) and Audio next to Image; a photo or an album stays Image only, and so does a post that only links a video on another site. yt-dlp uses the site's login from Cookies from Browser there, as gallery-dl does, and only for that site.

## [Account-Safe Rate Limits and Documentation Updates] - 2026-12-08

- **Automatic YouTube rate-limit protection** — automatically detects whether a YouTube download is running as a guest session, a signed-in account, or a YouTube Premium account (via **Video: Browser Cookies**), enforces a conservative rolling hourly limit (15 videos/hour guest, 30 videos/hour signed in), and pauses with a *"Try again in XX minutes"* message — plus an automatic protective cooldown if YouTube returns a rate-limit or bot-check error. This lowers the chance of a rate limit or an account block; it can't rule one out, and transcripts and Chat About Link aren't counted.
- **Polite batch caps and pauses** — playlists download at most 10 videos (5 for audio) per run with short pauses between items, a whole channel is refused (one of its tabs, such as Videos, works like a playlist), subtitles add a short delay, and image galleries cap at 30 files per run with pauses between files. Fast Download applies the playlist cap to any link that turns out to be a list.
- **Advanced: Disable Download Limits** — optional preference (off by default, not recommended, at your own risk) to turn off the built-in rate limits, caps, and delays.
- **Neutral descriptions** — updated the Store description and the tool descriptions for yt-dlp and Deno to refer to supported sites generally rather than singling out YouTube.
- **Video: Browser Cookies wording** — simplified the preference and documentation text to describe videos that require your login.
- **Rights-holder contact** — added a contact note under *Responsible use* in the README for rights holders and site owners.

## [Spotify Downloads Removed] - 2026-12-02

- **Spotify downloads are gone** — The Downloader no longer takes Spotify links, and spotDL is no longer one of its tools. A Spotify link is refused with a short message in Download, Fast Download, Chat About Link and the AI tools. The feature never downloaded from Spotify: it read a link's track list through a Spotify Developer app the user had to create, and fetched the same songs from YouTube Music. Spotify's Developer Policy does not allow a Developer app to be combined with another service's content, and fetching whole albums and playlists of commercial music is not what this extension is for.
- **What it left behind is removed** — on the next run, the spotDL program the extension downloaded (about 40 MB) and the settings it kept for it, the Spotify keys among them, are deleted from the extension's support folder. A spotDL you installed yourself is not touched. The Spotify and spotDL preferences are gone.
- **Your history stays** — earlier Spotify downloads remain in Download History, listed as Audio, and their files are untouched.
- **Responsible use** — the README now says what The Downloader is for: content you have the right to save. It also says that The Downloader does not remove DRM.

## [Markdown Pages, Recent Links and More Video Options] - 2026-12-02

- **Webpages as Markdown** — a third Save Mode next to Complete and Lightweight: the article's text, links, images, lists, code and tables as one `.md` file, with the title, source, author and dates on top for notes apps such as Obsidian. It needs no monolith, and when monolith is missing the set-up screen offers it.
- **Playlists and Channels** — a playlist or channel link lists its videos in the form: pick the ones you want, or leave it empty for all of them. They are saved into a folder named after the playlist, numbered in its order, and the live view shows which video it is on (2 of 5). A playlist with a private or deleted video still saves the rest and says what was left out.
- **Clip** — download only part of a video or its audio: `1:30-2:45`, `90-120` or `1:30-` (to the end). The cut is exact, and the file's name carries the clip's times.
- **Subtitles** — put a caption track the video has inside the file, or save it next to the video as `.srt`.
- **Audio Language** — a video with several soundtracks (YouTube's dubbed audio) lets you pick one, the original first. A dubbed download is saved under its own name (`… [German (Germany)].mp4`).
- **Copy Page as Markdown** (⌘⇧C in the form) — the article on the clipboard instead of in a file. Saving or copying a page that blocks apps (HTTP 403, 429) or is gone (404, 410) uses the Internet Archive's latest copy and says so, in the toast and in the file's front matter.
- **Markdown Images and Folder** — optionally save a page's images into an `assets` folder beside the `.md` file, so the note works offline (Webpage: Markdown Images, or the Images checkbox in the form). Webpage: Markdown Folder sends Markdown saves to a folder of their own, such as your Obsidian vault; a note saved inside a vault gets Open in Obsidian.
- **Linked Files** — a saved webpage can take the files it links to with it: PDFs, slides, archives, data and media on the page's own site go into an `assets` folder beside the page. The Download form lists them to choose from (Linked Files checkbox, or Webpage: Linked Files in the preferences, which Fast Download follows), and a Markdown note's links then point at the copies; a saved file the article itself doesn't link is listed at the end of the note.
- **Chat About Link Reads More** — a web page is read as Markdown, so a table keeps its rows, code its lines and a link its address (addresses are left out first when the model's context is small), and the model gets the page's outline, tags, update date and structured data: a product's price and rating, a recipe's times, an event's date. A link to a text or Markdown file (a raw README) can be chatted about and saved as Markdown; a saved Markdown file's relative links lead back to where it came from, and its images are saved with it when Images is on. For a video the model also gets its most replayed moments, a song's artist and album, a series' episode, its location, license and channel page; long descriptions go in full when the model has room. The same reaches Raycast AI through `read-link` and `get-link-info`.
- **Download a Moment** — in Chat About Link, an answer's timestamps open the Download form with that part of the video filled in as the clip.
- **Check Tools** — a new command that lists every tool The Downloader uses with its version, where it was found and whether it runs, reads a test link, and copies diagnostics for a bug report (without your home folder's name or any secret).
- **Fast Download Without a URL** — takes the link in your clipboard, or the browser tab you're on, so it works from a hotkey.
- **Download History** — export the list as CSV or JSON, remove the entries whose files are gone, and see each day's total size.
- **Recent Links** — type `@` in Raycast AI Chat and choose Recent Links to mention a link you downloaded or chatted about. Its transcript, caption or article is attached to the message, from the same cache Chat About Link and `read-link` use.
- **Video: Metadata** — optionally write the title, channel, date and chapters into the file, with the thumbnail as cover art.
- **SponsorBlock** — cut sponsors out of YouTube downloads, or also self-promotion, intros and outros. Chosen in the Download form for one download, with the default under Video: SponsorBlock in the preferences.
- **Video: Browser Cookies** — optionally give yt-dlp the browser chosen under Cookies from Browser, for age-restricted, private or members-only videos. The Custom Browser Spec takes a Firefox container (`firefox::Work`).
- **FLAC and WAV** audio for videos, next to MP3, M4A and Opus.
- **Filetype Checked Against the Link** — the form asks yt-dlp what each link holds and offers only what it can give: no Video for an audio-only track, no Audio for a silent clip, no Transcript without captions, no Image without a thumbnail, and only Website for a page with no media (a Wikipedia article, say), whatever the site. A webpage with a video also offers Image and Transcript. The Filetype info says what was left out and why; a link yt-dlp can't read for another reason shows why, and the download can still be tried.
- **Raycast AI Model** — GPT-6.2 Sol joins the list.
- **Audio from Raycast AI Chat** — `@the-downloader` can save only a video's audio (MP3, M4A, Opus, FLAC or WAV), and asks before it downloads anything.
- **Fixes**
  - A public Vimeo video downloads without an account again: yt-dlp's reader for vimeo.com pages now needs a login, so the video is read through Vimeo's player.
  - A video that does need a login says to turn on Video: Browser Cookies, instead of listing yt-dlp's command-line options. Chat About Link and Raycast AI, which read a video without your login, point to Download instead.
  - The reason a download failed is readable in dark mode.
  - Smallest File keeps a video's own language: on a video with dubbed soundtracks it used to save a dub.
  - A DRM-protected video says it can't be downloaded, instead of suggesting other formats.
  - Force IPv4 now applies to the download, the thumbnail and the transcript, not only to the preview.
  - A download folder with `%` in its name works, and very long titles no longer exceed the file-name limit.
  - A playlist or channel link shows its first video's details right away instead of reading every entry first.
  - Stop during the merge step also removes the downloaded streams and the half-written file.
  - A long conversion to MP3 or a big merge is no longer stopped as "stuck"; a huge Network Idle Timeout no longer stops every download at once.
  - A failed download's toast shows the error itself instead of pages of warnings; a gallery that failed part-way says how many files were saved.
  - A link pasted or copied with a trailing space or line break is accepted in Download, Fast Download and the clipboard auto-load.
  - Pressing Download while one is running returns to its live view instead of covering its Stop button.
  - Chat About Link: a question asked while the saved chat was loading can't replace it; an older load can't overwrite a newer one; an X post without a video is read as a post; nested lists keep their parent items; Chinese, Japanese and Thai questions find the matching passages; Wikipedia pages get their real title.
  - Ollama: an address typed without `http://` works, and an embedding model is no longer picked as the default.
  - On Windows, tool output is read as UTF-8 and no console window flashes up for each tool run.
  - Stopping or timing out a video's details ends everything yt-dlp started (its deno; on Windows the Python behind `yt-dlp.exe`), not only yt-dlp itself.
  - Chat About Link asks before it stops a running download: it opens in place of the Download command.
  - A summary of a very long video on a small model (Apple Intelligence) merges its notes first instead of cutting each to a few words; an empty model answer shows as an error instead of an empty reply.
  - Images for the AI are recognized by their content, so a JPEG served as `image/jpg` is read and an SVG or an error page is skipped.
  - Pages made mostly of scripts, or with an endless feed, are read in a fraction of the time.
  - Download History notices a file moved or deleted while it's open.
  - Spotify downloads work into a folder with `{` or `}` in its name.
  - A tool path preference set to the folder instead of the program uses the program inside it.
  - An error from a tool too old for an option says to update it; a failed update isn't offered again before every download.
  - Download History shows why it couldn't be read, with Try Again, instead of looking empty, and checks for missing files without slowing the list.
  - Transcript downloads use Video: Browser Cookies too, so a members-only video's captions can be saved.
  - The links in this extension's Store page lead to its guides on GitHub instead of a missing page.
  - Stopping a Markdown save shows Cancelled instead of a failure.
  - Filetype Image on a playlist or channel link saves the first video's thumbnail, not one for every video.
  - Asking Raycast AI to download a playlist or channel link no longer downloads every video of it: it says to use Download, which lists them.
  - A page that uses its own elements with names such as `<svg-icon>` is read whole; its text used to go missing.
  - A video site's video that yt-dlp finds no formats for (a region block, a site change) keeps its Video and Audio options and says what may be wrong, instead of offering only Website.
- gallery-dl's links point to Codeberg, where its development moved.
- Updated to Raycast API 2.14 (the Node.js 26 runtime), execa 10 and TypeScript 6.

## [Initial Release] - 2026-10-29

Download videos, audio, image galleries, Spotify music and complete webpages from Raycast, and chat with AI about any video, post or article. The Downloader started from [Video Downloader](https://www.raycast.com/vimtor/video-downloader) by vimtor and its contributors.

- **Download** — paste a link and The Downloader picks the tool: yt-dlp for video and audio, gallery-dl for image galleries, spotDL for Spotify, and monolith for complete webpages saved as one `.html`. Transcripts and thumbnails too. Once a link is read, the form shows the channel, duration, views and best quality, with an estimated size for every quality; Media Preview (⌘Y) shows the thumbnail, description and formats.
- **Live download view** — a progress ring, speed, time left, size, a speed chart and the steps (Prepare → Video → Audio → Merge → Saved). Stop Download is the first action; Esc returns to the form while the download continues in a toast.
- **Fast Download** — a link as the command's argument, downloaded right away with your saved defaults.
- **Download History** — everything downloaded, grouped by day, searchable and filterable by type, with Open File, Show in Finder, Download Again and Remove.
- **Chat About Link** — ask anything about a video (its timestamped transcript, chapters and statistics; answers link to the moment), a social post or an article. Use Raycast AI, Apple Intelligence (macOS 27, on-device) or a local Ollama model, with Answer Style, Answer Language and Custom Instructions. Chats are saved, and when a page blocks apps or is gone, you can read the Internet Archive's copy.
- **Raycast AI Chat** — Download Video, Read Link and Get Link Info tools, plus the Summarize Link, Study Notes and Performance Check skills.
- **Setup and updates** — missing tools install through Homebrew (macOS) or winget (Windows), and outdated ones are offered an update before a download. spotDL's prebuilt binary comes from its GitHub releases and is checked against its SHA-256.
- **Privacy** — links are validated before any tool sees them, the page reader and the AI download tool never reach your local network, browser cookies are used only when you pick a browser, and the auto-downloaded or Homebrew spotDL gets the Spotify client secret from a private config file rather than its command line (falling back to the command line only when that file can't be written).
