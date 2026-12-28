# The Downloader Changelog

## [Background Downloads, Followed Channels and Search Library] - {PR_MERGE_DATE}

**Changes to know about**

- **Downloads keep running** — a download goes on after you leave the command or quit Raycast. Leaving the Download form no longer stops it; Stop Download does. Running downloads are listed first in Download History, and a notification says how one you left ended (turn it off with Advanced: Notify When Finished).
- **Cookies from Browser covers more** — if you have a browser chosen there, pages you save or open in Chat About Link, their images and linked files are now read with its login too, not only galleries. Direct files and videos are asked for without your login first, and with it once the site keeps them from guests. Each site gets only its own cookies, and Raycast AI still reads pages and videos without them. On Windows this needs Firefox, Zen, Floorp or LibreWolf, and the error now says so.
- **yt-dlp's configuration file is now ignored** — options in your own `yt-dlp.conf` no longer apply. If you relied on them, turn on Advanced: Use yt-dlp Config File. gallery-dl's configuration is still read.

**New commands**

- **Download Links** — queue several links at once from the clipboard, the selected text, the browser's open tabs or the search bar, up to 20 per batch. It shows what each link holds, and takes numbered ranges such as `file[001-025].zip`.
- **Followed Channels** — follow a YouTube channel or playlist, a TikTok or SoundCloud profile, or a podcast, and what is new is downloaded by itself into a folder of its own. It can also download everything a channel has, one video at a time within the hourly YouTube limit. Run Check Followed Channels once to turn on its background checks.
- **Search Library** — find any word said in the videos and recordings you downloaded, or written in the pages and notes you saved, and play the file from that moment. Ask AI About This answers a question from all of it, and Raycast AI has `search-library`. Turn it on with Library: Make Downloads Searchable. The text stays on your computer.
- **Menu Bar Downloads** (macOS) — see, pause, resume and stop your downloads from the menu bar, and open your latest files.

**Downloading**

- **Queue** — up to three downloads run at once and the others wait their turn (Limits: Downloads at Once). When a site refuses a download, only that site's queue is held back.
- **Pause and resume** — pause video, audio, playlist, gallery and file downloads, and go on later from where they stopped. A lost connection is resumed by itself, and a download survives the computer going to sleep.
- **Live streams** — record a stream that is live now, or one that starts later, as video or audio. Stop and Save keeps what was recorded, also in numbered parts of 5 to 60 minutes. YouTube and Twitch can be recorded from the start. A recording is saved after 4 hours unless you change Live: Maximum Recording Length.
- **Direct files** — a link straight to a file (a PDF, an archive, an installer, a picture…) is downloaded as that file, not saved as a webpage. Local and private addresses are refused.
- **What a post really has** — a post on X, TikTok, Facebook, Bilibili, Bluesky and others is checked before Download offers its file types, so a post with only pictures offers Image and says how many it found. Fast Download, Download Links and Raycast AI save them too.
- **Galleries** — Pick Items chooses files from a gallery by their previews, Gallery Media takes only its images or only its videos, and whole X profiles can be downloaded when you are signed in.
- **More video sites** — a page that is a video or a track on a site yt-dlp knows (TED, Loom, Bandcamp, PeerTube…) now starts on Video or Audio instead of being saved as a webpage.
- **Save as GIF** — turn a video, or a section picked with Clip, into a silent loop.
- **Preferred Codec** — prefer H.264, HEVC, VP9 or AV1. By itself, a TikTok now downloads as H.264, which plays everywhere.
- **Quality of vertical videos** — 1080p, 720p and 480p now count the shorter side, as sites do. When a site has nothing within the chosen quality, its smallest version is downloaded instead of failing.
- **File names** — Video: File Name sets how videos and audio are named, with `{title}`, `{id}`, `{uploader}`, `{date}`, `{site}` and `{resolution}`. The default is as before.
- **Copy Media URL** — copy the direct address of what Download would fetch.

**Transcripts, chat and pages**

- **Transcripts without captions** — with Transcript: Transcribe Locally Without Captions on, a video or reel without captions is transcribed on your computer, for Download, Chat About Link and Raycast AI. Windows uses Whisper, which downloads itself on first use (0.6 GB, or 1.3 GB with an NVIDIA graphics card). Macs with Apple Silicon use desertant, a third-party tool you install yourself.
- **TED and Loom** — Chat About Link and Raycast AI read what is said in them, with timestamps.
- **Pages** — more sites that refused The Downloader can be read and saved. Saved Markdown keeps headings, tables, nested lists and footnotes, and pages in older encodings have the right letters.
- **Fixes** — Download no longer crashes when a needed tool is missing, and takes the next link while the first one still downloads. Files can be saved to exFAT and FAT32 drives on Windows. SoundCloud previews are named as such, and very long links are accepted.

## [Playable Instagram Videos] - 2026-12-22

- **Instagram videos open in QuickTime**: with **Video: Container** set to MP4, Instagram posts and reels now download as H.264. Before, they came down as VP9 inside an MP4, which QuickTime can't play, and a reel failed when a quality of 1080p or lower was picked.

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
