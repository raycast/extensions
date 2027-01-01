# Supported Sites

The Downloader picks the right tool for each URL automatically.

## Videos & audio

Handled by [yt-dlp](https://github.com/yt-dlp/yt-dlp) — YouTube, Twitch, Vimeo, TikTok, X, Bilibili and hundreds more.

Full list: <https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md>

A page of a site yt-dlp knows by name that is one video or track (a TED talk, a Loom recording, a Bandcamp song) is downloaded as that, also by **Fast Download** and **Download Links**. An article with a video in it is saved as the page; choose **Video** in **Download** for its video.

In the **Download** command you can also grab just a video's **thumbnail** image — pick the *Image* filetype.

A channel, playlist, profile or podcast that yt-dlp can list can be followed, or downloaded whole, in **Followed Channels**.

## Image galleries

Handled by [gallery-dl](https://codeberg.org/mikf/gallery-dl) — Reddit, Imgur, Pixiv, DeviantArt, Flickr, Instagram and hundreds more.

In the **Download** command, a post on Reddit, Imgur, Tumblr, Flickr, Pinterest or Instagram that is a video also offers **Video** and **Audio** (yt-dlp) next to **Image**. A post that only links a video on another site (a Reddit post of a YouTube video) stays an image post: paste the video's own link instead. Instagram reels download as video.

A post on X, TikTok, Facebook or Bilibili can hold a video, pictures or both, and its address doesn't say which. The Downloader asks gallery-dl first, and then offers only what the post has.

A whole X profile (`x.com/name`, or its media, likes or replies) is a gallery too: its images and videos are downloaded with gallery-dl. X shows a profile only to someone signed in, so set **Cookies from Browser** in the extension preferences.

Full list: <https://codeberg.org/mikf/gallery-dl/src/branch/master/docs/supportedsites.md>

## Webpages

Any URL that isn't a video or gallery source, and where gallery-dl finds no images and yt-dlp no video of the site's own, is saved by [monolith](https://github.com/Y2Z/monolith) as a single self-contained `.html` file — every image, stylesheet, and script embedded, so the page opens offline exactly as it looked online.

Or pick the **Markdown** save mode: the article's text (what a browser's Reader View shows) with its links, images, lists, code and tables, as a `.md` file. It needs no extra tool, but only works for pages that have readable text without JavaScript. A page behind a login is read with yours when **Cookies from Browser** is set.

## Not supported

Spotify links are not supported: The Downloader doesn't download music from Spotify.

Sites that require an in-app login or OAuth sign-in are not supported.

Where you are signed in with your browser, set **Cookies from Browser** in the extension preferences: galleries, posts, pages and files are then asked for with that browser's session cookies, and so is a video its site keeps from guests. Turn on **Video: Browser Cookies** to use them for every video from the start.
