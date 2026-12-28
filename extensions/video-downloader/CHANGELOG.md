# Video Downloader Changelog

## [Firefox Containers] - {PR_MERGE_DATE}

- Optionally select a Firefox container for browser cookies. Leave it blank to keep the existing behavior.

## [Instagram and YouTube Fixes] - 2026-12-27

- Instagram posts and reels now download as H.264 by default, so they play in QuickTime and get a Finder preview
- Downloading a video again in a different format saves it under its own name, such as `[1078p VP9]`, instead of saying it was already downloaded
- Downloading the same format again says "Already Downloaded" instead of "Downloaded"
- Download History's sidebar shows a video's codec and height next to its format
- An Instagram story that yt-dlp can't read, or a post that needs you to sign in, now shows a plain message instead of yt-dlp's error
- When YouTube refuses downloads from your Mac for a while, the message says so and suggests trying again later

## [Widgets] - 2026-12-22

- A new **Recent Downloads** widget shows your newest downloads on Raycast's root search, marked as a video or an audio file. Click one to open its file, or Option-click to show it in Finder. Clicking a failed download, or one whose file is gone, opens Download History
- A new **Downloads in Progress** widget shows a ring for each running download, and how many of a batch are done. When nothing is running, it shows the last download or batch. Click a batch to see it in Download History
- The Voz setting now comes right after Fast Remux in Preferences

## [Convert Downloads] - 2026-12-21

- A new **Convert with Media Converter** action on a finished download in Download History opens the Media Converter extension with the file filled in, or its Store page if you don't have it
- Extracting a transcript no longer downloads the whole video first when your yt-dlp config file contains `--no-simulate`

## [Batch Downloads] - 2026-12-21

- A new **Download Batch** command downloads several links at once. Paste links, or any text with links in it, pick a quality and press Download Batch. **Import URLs from Browser Tabs** (⌘⇧B) adds your open tabs
- A batch downloads up to 100 videos, three at a time, and keeps going after you close Raycast. Links that can't be read are skipped: the toast counts them, and **Copy Error** lists each one with its reason
- A playlist link opens a chooser: tick the videos you want, search by title and press ⌘↵ to download. A playlist is read up to 500 videos. Videos already in the playlist's folder are tagged "Downloaded" and start unticked
- Sites that list a playlist without its tracks' names, such as SoundCloud, show each track's name from its link at once, then fill in the real title, artist and length as they load
- Audio tracks are called audio files throughout, from Select Audio File to Download History, and Download History shows each track's artwork. **Download All** in the Actions panel downloads every track, ticked or not
- In Download Video, **Choose Videos…** replaces the "Download entire playlist" checkbox for a link to a playlist or to a video inside one. Download Video now always downloads only the video shown
- Videos from a playlist, or from a post with several videos, are saved in a folder named for it, inside your download folder
- A playlist with no name goes in Playlist, or Playlist-1 and so on, and returns to its own folder when downloaded again. Other links are saved in the download folder itself
- After a batch starts, Download History shows just that batch, with waiting videos listed in the order they start. **Retry Failed Downloads** restarts what failed, and the red **Cancel All Downloads** asks before it stops everything
- **Download Again** appears when a finished download's file has been moved or deleted. A video from a batch restarts right away; any other opens Download Video with its link filled in
- Download History tags each video with its file format, such as MP4 or MP3, and shows a playlist's name beside it when the sidebar is hidden
- A failed connection now says "Couldn't Reach the Site" and offers Try Again, instead of showing yt-dlp's own output
- Text that starts with a dash, such as `--exec=x`, is no longer accepted as a link by Download Video or the AI tools
- A link you type in Download Video is no longer replaced when autofill finishes reading your browser tab
- Thanks to @victorhugoguimaraes for the original batch download pull request (raycast/extensions#33001)

## [Subtitles] - 2026-12-20

- A new **Download Subtitles** action saves a video's subtitles as an `.srt` file, in any written or auto-generated language the site offers. It's in Download Video once the formats load, and on a finished download in Download History, where the file goes beside the video
- A **Subtitles** checkbox in Download Video saves the chosen language's `.srt` beside every download, and stays on until you turn it off
- Download History tags each video with the subtitle languages saved beside it, with a color per language, and a new **Open Subtitles** action opens them. Languages you already have are marked "Downloaded" when you pick one
- Download History has a sidebar with the video's thumbnail, details and saved subtitles; click a language to open its file. **Hide Sidebar** (⌘⇧D) turns it off
- Download History shows each video's site instead of its full URL, and a checkmark instead of "Completed", leaving more room for the title
- **Remove from List** in Download History is now **Remove from History**, with the shortcut ⌃X and a toast once the entry is gone
- Video Downloader now ignores your yt-dlp config file, which could change where files are saved. To apply it, for a proxy or a rate limit, turn on the new **Use yt-dlp Config File** preference
- A download folder with a `$` in its name, such as `$Videos`, now gets the file. yt-dlp used to read the `$` as a variable and save somewhere else
- The Download Video and transcript AI tools now refuse text that isn't a video link instead of passing it to yt-dlp
- **Strict Redaction** now hides email addresses in debug logs too. With it off, the logs show them

## [Optional Local Transcription] - 2026-12-19

- Extract Video Transcript can now use Desert Ant Voz on Apple Silicon when the requested subtitles are missing or empty. Enable it in preferences after installing the CLI.

## [Background Downloads] - 2026-12-17

- Downloads now keep going after you close Raycast. A new **Download History** command lists active and finished downloads, with actions to cancel one, open the file or its folder, copy its path, and clear finished downloads
- On macOS, a notification says when a download finishes or fails. Canceling a download sends none
- Progress now shows the item number in a playlist, the speed and the time left, and a Packaging step while yt-dlp merges the file
- When a playlist finishes, the toast says how many items were downloaded and how many were already in your download folder
- Pressing Download again for a download that's still running says "Download Already Running" instead of starting a second copy
- Links to an M4A or MP4 file, and sites such as Newgrounds, now list their formats in the Format dropdown
- A video with no sound downloads as is, and Vimeo's audio streams now appear under Audio Only
- A video that needs you signed in, such as on Vimeo, now says "Video Requires Sign-In" and names the browser to sign in with
- When a link has no video yt-dlp can find, the extension reads at most 5 MB of the page to look for an embedded player, and now gives up early if the link is a media file or a large download

## [Setup Checks] - 2026-12-16

- When an outdated yt-dlp can't read a YouTube video, the error now says "yt-dlp Needs an Update" and leads with Update Libraries (⌘⇧U on macOS, Ctrl+Shift+U on Windows), instead of the misleading "Requested format is not available"
- A yt-dlp more than 30 days old now shows a note under the URL field, before it fails
- Update Libraries now also checks your setup: yt-dlp's age, the JavaScript runtime (Deno) and challenge solver YouTube needs, ffmpeg and ffprobe, and whether your browser's cookies can be read
- After an upgrade, a video that failed to load is loaded again automatically
- Pages that yt-dlp reads as a single file, such as a podcast episode, now load and offer that file, instead of failing with "Cannot read properties of undefined"
- A video embedded in a page that yt-dlp can't read on its own, such as a Mux player or a video file linked in the page, is now found and offered under the page's title. A page with no video says "No Video Found" instead of "No video formats found!; please report this issue"
- "Open in Finder" is now "Show in Finder" ("Show in Explorer" on Windows)
- The debug log's list of formats is now an aligned table with rounded numbers
- Updated dependencies, including execa 10, ESLint 10 and TypeScript 6

## [Fix] - 2026-10-31

- Auto-dubbed YouTube videos no longer fill the Format dropdown with identical-looking copies of each format, one per dubbed language. Each format is listed once, and a new Audio Language dropdown (shown only for dubbed videos) picks the soundtrack, defaulting to the original.
- Fixed the default format (and the AI tool's download) sometimes being a dubbed soundtrack instead of the original
- Downloads in a dubbed language are saved under their own file name (e.g. "… [Polish].mp4")
- A download that yt-dlp skips because the file already exists now says "Already Downloaded" instead of "Downloaded"
- Pasting something that isn't a link now says "Not a Video Link" instead of offering Try Again, and error messages no longer start with yt-dlp's internal tags like "[generic]"
- Added a "Cancel Download" action (⌘. on macOS, Ctrl+. on Windows) to the download progress toast
- Format entries now show the codec, plus the frame rate above 30 fps and HDR, so formats that share a resolution can be told apart. Audio entries lead with their language, and YouTube's volume-normalized copies are labeled "DRC".
- Fixed yt-dlp missing YouTube formats when run from Raycast: it couldn't find the JavaScript runtime (deno) that Homebrew installs alongside it
- Added a "Debug Logging" preference that shows the raw yt-dlp output and every format it returns in the console, and a "Strict Redaction" preference that hides URL query strings in those logs before you share them
- Updated to Raycast API 2.x and refreshed dependencies, which resolves an esbuild security advisory
- The "Try Again" shortcut now uses the standard Refresh shortcut on each platform (⌘R on macOS, Ctrl+R on Windows)

## [Fix] - 2026-10-28

- Fixed "Couldn't check versions" in Update Libraries when yt-dlp or ffmpeg has an update. `brew outdated` exits with code 1 whenever something is outdated, and that was treated as a failure, so the check failed exactly when there was something to upgrade.
- Update Libraries now shows the installed version instead of the latest version in Homebrew.

## [Improvement] - 2026-10-09

- Add "Fast Remux" preference (enabled by default) to package streams directly into the target container (`--remux-video`) instead of re-encoding (`--recode-video`), delivering near-instant downloads with zero CPU transcoding overhead and no quality loss
- Fix progress toast getting falsely stuck on "Formatting Video: 100%" during stream downloads and post-processing

## [Fix] - 2026-09-23

- Fixed unlisted Vimeo links (`vimeo.com/<id>/<hash>`) failing with "The web client only works when logged-in". They are now downloaded through the public player URL, so no Vimeo login or browser cookies are needed.
- Fixed Vimeo videos being wrongly rejected as "Live streams are not supported". Vimeo leaves the live status empty; only videos that are actually live or upcoming are rejected now.
- Hid yt-dlp's harmless "Failed to parse XML" warning on Vimeo videos (the download falls back to HLS and succeeds).

## [Fix] - 2026-07-09

- Fixed transcript extraction failing with `ENOENT: no such file or directory, mkdir '~/Downloads/.tmp-subtitles'` when the Download Path preference contains a literal `~` (its default value). Node's fs APIs don't expand `~`, so the path is now expanded to the user's home directory before use.

## [Improvement] - 2026-07-09

- The download action and progress toasts now say "audio" instead of "video" when you pick an audio-only format (MP3, M4A, etc.) — the button reads "Download Audio", and toasts read "Downloading Audio", "Formatting Audio", and "Audio Downloaded"

## [Improvement] - 2026-06-04

- Added a "Use Cookies from Browser" preference to fix X/Twitter "Bad guest token" failures by using your logged-in session (also helps with age-restricted and private posts)
- Failures are now recoverable: added a "Try Again" action (⌘R) so a transient error no longer leaves the command stuck
- Clearer error messages — failures like an unsupported site now show a plain-language reason instead of the raw command output, and only offer "Try Again" when retrying could actually help
- Added a "Copy Logs" action to failure toasts for easier debugging
- Added an "Update Libraries" shortcut to the download-failed toast to quickly update yt-dlp and FFmpeg
- Space out requests and retry known extractor errors to reduce rate-limit failures
- Download success/failure is now determined by yt-dlp's exit code, and a file that downloaded despite a non-fatal error can still be opened
- Download progress in the toast is no longer overwritten by background log output
- The Update Libraries view now shows a timestamp, and surfaces an error instead of spinning forever when a check fails
- Added a "Download entire playlist" option that appears for playlist URLs (defaults to downloading just the linked video)
- Fixed video titles being truncated at the first period, exclamation, or question mark (e.g. "Dr. Mehmet Oz…" no longer becomes "Dr")
- Transcript extraction now returns the requested language instead of falling back to another
- Fixed file path detection for downloads on Windows
- Friendlier placeholder for the video title before a URL is queried
- Updated dependencies

## [Improvement] - 2026-01-28

- Added MP3 format option for audio downloads
- Fixed slow video info loading for playlist URLs
- Fixed download progress not updating in real-time

## [Fix: Windows Path Resolution Issues] - 2025-12-07

- Resolved error with `winget` command detection on Windows systems
- Fixed path validation issue where `fs.existsSync()` incorrectly returned false for existing Windows paths

## [Feat: Windows Update Libraries Support] - 2025-12-07

- Added support for updating yt-dlp and FFmpeg on Windows using winget

## [Improvement] - 2025-11-11

- Updated extension icon.

## [Fix: Update Button Text to "Open in Explorer" on Windows] - 2025-10-20

- The text on the "Open in Finder" button will now display "Open in Explorer" on Windows.

## [Fix: Instagram Same Title Issue] - 2025-10-03

- Resolved a bug where videos from the same Instagram user overwrote each other due to identical filenames. Filenames now include both username and video ID for uniqueness.
- Updated dependencies.

## [Fix: Long Video Name Compatibility] - 2025-09-29

- Resolved issues with long video names on Windows and macOS.
- Automatically removes invalid characters from video file names to ensure compatibility.

## [Fix: Add install flags] - 2025-09-15

- Added acceptance flags when installing packages with winget.

## [Feat: Windows Support] - 2025-09-12

- Added support for Windows OS, enabling video downloads and transcript extraction on Windows devices.
- Ensured compatibility with Windows-specific file paths and dependencies.
- Improved installation and setup instructions for Windows users.
- Fixed platform-specific bugs to provide a seamless experience across Windows and macOS.

## [Chore: Fixed a typo in the installation view] - 2025-08-22

## [Chore] - 2025-03-10

- Rename extension folder and handle to `video-downloader`

## [Fixes] - 2025-03-07

- Avoid to run `onSubmit` while fetching video

## [Features] - 2025-03-05

Enhanced extension with AI. You can now download videos and extract transcripts by @-mentioning the extension in Raycast AI.

- Add a new tool for downloading videos
- Add a new tool for extracting transcripts

## [Improvements] - 2025-03-05

- Add support to manage installed Homebrew libraries
- Add support for checking if libraries outdated
- Adjust preferences usage code to make used options more intuitive
- Organize command views to keep entry file clean
- Update tsconfig lib to `es2022` to match Node.js 18

## [Features] - 2025-03-04

- Add support for downloading all possible formats
- Use a short & good video for placeholder
- Update screenshot

## [Improvements & Fixes] - 2025-02-21

- Use `execa` instead of `nano-spawn` for advanced usages
- Fix Homebrew installer & use more friendly toasts with actions for downloader & Homebrew installer
- Add some troubleshooting tips to preference descriptions
- Update extension description to cover more users
- Bump all dependencies to the latest

## [Improvement] - 2025-02-21

- Add an experimental preference option for forcing IPv4 to solve some network issues
- Add a message to remind users not to close the current window while installing homebrew packages

## [Enhancements] - 2025-02-17

- Unlock its full ability from all sites
- Move the warning message to the form description
- Only show download failed message on errors
- Fix live video condition
- Add a link accessory to the form view to show the supported sites
- Mention the `yt-dlp` in readme
- Mention supported sites in readme
- Comment `Can I download clips from YouTube` out since we don't support it yet
- Update screenshots since the format selector is not ready yet

## [Improvement] - 2025-02-15

- Add a preference option for toggling read URL from clipboard support
- Add a preference option for toggling read URL from selected text support

## [Fixes] - 2025-02-12

- Add a preference option for toggling Browser Extension support

## [Improve Error Message] - 2025-02-04

- Improve error message
- Fix URL validator while link has no protocol prefix
- Replace `execa` with `nano-spawn`
- Adjust import orders
- Fix `yt-dlp` from preferences

## [Fixes] - 2025-02-03

- Fixed error: Unable to get selected text from frontmost application

## [Insert active tab URL] - 2025-02-02

- If the raycast browser extension is installed, the extension will automatically insert the active tab URL into the input field

## [Improve URL Validator] - 2025-01-23

- Improve `isYouTubeURL` function
- Bump all dependencies to the latest

## [Simplify Extension] - 2025-01-22

- Simplified the extension by focusing on core functionality and relying on the `yt-dlp` executable instead of fork libraries which give so many issues.

## [Enhancement] - 2024-11-25

- Update README with FAQs

## [Fixed bug #15306] - 2024-11-11

- Fixed the highest quality bug

## [Add WAV support] - 2024-10-21

- Added WAV support for audio downloads

## [Remove empty dropdown items] - 2024-08-29

- Removed empty dropdown items from the format selection to improve user experience
- Added mp3 keyword for audio options

## [Update package dependency] - 2024-08-12

- Update the `@dustube/ytdl-core` dependency to resolve the video download failure issue.

## [Fix video not found] - 2024-08-01

- Update the `@dustube/ytdl-core` dependency to fix the video not found issue

## [Fix Live Premiere video download] - 2024-07-30

- Fix the live premiere video download issue

## [Fix download failed] - 2024-07-16

- Replace the `ytdl-core` with `@distube/ytdl-core` to fix the download failed issue

## [Update copy the video or audio file name with the video title] - 2024-07-05

- Update copy the video or audio file name with the video title
- Fix the key rendering problem in the format dropdown

## [Fix FFmpeg v7 error] - 2024-05-26

## [Update FFmpeg installation docs] - 2024-04-17

## [Error handling for livestreams] - 2023-10-28

- Show unsupported error message for livestreams links

## [Better error handling] - 2023-10-28

## [Add trimming support] - 2023-09-03

- Added optional `Start Time` and `End Time` fields to trim the output video

## [Sanitizing file name] - 2023-08-08

## [Added new format] - 2023-08-05

- Updated ytdl-core dependency from ^4.11.4 to ^4.11.5
- Added an option to enable .webm for higher quality downloads

## [Custom `ffmpeg` path] - 2023-07-08

- Added a preference so users can configure the `ffmpeg` executable path

## [Added metadata images] - 2023-06-19

- Added metadata images
- Updated dependencies

## [Initial Version] - 2023-03-28
