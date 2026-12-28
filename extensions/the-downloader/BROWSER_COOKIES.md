# Cookies from Browser

Some things are only there for people who are logged in — whole X profiles, private subreddits, Patreon posts, a members' article, an age-restricted video. The Downloader can borrow cookies from a browser you're already logged into, so sites show it the same content they show you. It is off until you choose a browser.

## Videos

A video on an image gallery site (an Instagram reel, a Reddit or Pinterest video) uses the same browser as the site's images. Any other video is asked for without your login first. Only when the site refuses a guest (an age-restricted, private or members-only video) is it asked for once more with your login. This way your account isn't used for videos anyone can get: a site can limit an account that downloads a lot. Turn on **Video: Browser Cookies** to use your login for every video from the start.

## Pages and files

A page you save (Markdown or HTML), copy as Markdown or open in Chat About Link is asked for as your browser asks for it: under Firefox's name and with your browser's cookies for that site. A page's images and linked files get the same cookies when they are on the page's own site. A site that refuses is asked once more under The Downloader's own name, without your cookies. Some sites refuse any app all the same, or do after a few pages in a row: open those in your browser.

A direct file is asked for without your login first, and with it when the site refuses or answers with a web page.

## What your cookies are used for

- Each site gets only its own cookies. They are read by yt-dlp or gallery-dl on your computer when they are needed, and The Downloader doesn't keep them. While a page is saved as HTML, that site's cookies are in a temporary file, which is removed right after.
- **Raycast AI reads pages and videos without your login**, also without one you may have in yt-dlp's own configuration file (**Advanced: Use yt-dlp Config File**). A link an AI follows may come from a text it read, and shouldn't open what only you can see. A post (Instagram, Reddit, X…) is read with it, since those sites show a guest next to nothing. A download asked for through Raycast AI follows the same settings as the Download command, and asks before it starts.
- Without a browser chosen, or when its cookies can't be read, pages and files are asked for as a guest.

## Pick your browser

Open the extension's preferences and find **Cookies from Browser**. Pick the browser you're logged into:

Chrome, Chromium, Firefox, Safari, Edge, Brave, Opera, Vivaldi, LibreWolf, Arc, Zen, Floorp, or **Custom**.

That's it for most people — the extension finds the right profile automatically.

If the browser isn't installed (or hasn't been opened yet, so it has no cookies on disk), a gallery download stops with a toast like _"No Arc profile with cookies was found"_. Install/open the browser, or switch to **Custom**.

## Windows: use Firefox or a browser built on it

On Windows, Chrome and most browsers built on it lock their cookies so that no other app can read them, yt-dlp and gallery-dl included. Sign in to the site in Firefox, Zen, Floorp or LibreWolf and pick that one.

## macOS: Chrome-family browsers and the Keychain

On macOS, Chrome, Chromium, Edge, Brave, Opera, Vivaldi and Arc encrypt their cookies with a key that the browser keeps in your Keychain (for example _"Chrome Safe Storage"_). To read those cookies, gallery-dl and yt-dlp ask macOS for that key, and macOS shows a prompt where you choose **Allow** or **Deny**. The Downloader itself never reads or writes the Keychain, and nothing is asked unless you pick one of these browsers.

Firefox (and Zen, Floorp, LibreWolf) and Safari don't use the Keychain for cookies, so they never trigger this prompt. On Windows there is no Keychain prompt for any browser.

## Custom Browser Spec

Pick **Custom** when:

- Your browser isn't in the list above.
- You want a non-default profile (e.g. a work profile, or `Profile 2` instead of `Default`).
- Your profile lives somewhere unusual.

Then fill in **Custom Browser Spec** with a gallery-dl `--cookies-from-browser` value (yt-dlp takes the same form).

For a Firefox Multi-Account Container, name it after two colons: `firefox::Work` reads only that container's cookies.

### Format

```
<browser>[:<profile-or-path>]
```

`<browser>` is what gallery-dl understands: `chrome`, `chromium`, `edge`, `brave`, `opera`, `vivaldi`, `firefox`, `safari`, etc. For Chromium-derived browsers not in that list (Arc, Thorium, …), use `chromium`. For Firefox forks (Zen, Floorp, LibreWolf, Waterfox, …), use `firefox`.

### Examples

A specific Chrome profile by name:

```
chrome:Profile 2
```

A Firefox-fork profile by full path (Windows):

```
firefox:C:\Users\you\AppData\Roaming\Waterfox\Profiles\abcd1234.default
```

A Chromium-fork profile by full path (macOS):

```
chromium:/Users/you/Library/Application Support/Thorium/Default
```

Anything you put here is passed straight to gallery-dl's `--cookies-from-browser`, so gallery-dl's docs are the source of truth (see `extractor.*.cookies`): https://codeberg.org/mikf/gallery-dl/src/branch/master/docs/configuration.rst

### Finding your profile

- **Firefox-family** (Firefox, Zen, Floorp, LibreWolf, Waterfox): visit `about:profiles` — the "Root Directory" of the profile you use is the path you want.
- **Chromium-family** (Chrome, Edge, Brave, Arc, Vivaldi, Thorium): visit `chrome://version` (or the equivalent for your browser) — "Profile Path" is what you want.

The profile must have been opened at least once and have a cookies file (`cookies.sqlite` for Firefox; `Cookies` or `Network/Cookies` for Chromium).
