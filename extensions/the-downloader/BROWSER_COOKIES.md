# Cookies from Browser

Some image galleries require you to be logged in — whole X profiles, private subreddits, Patreon posts, certain Pixiv works, and so on. The Downloader can borrow cookies from a browser you're already logged into, so gallery-dl sees the same content you do.

## Videos

A video on an image gallery site (an Instagram reel, a Reddit or Pinterest video) uses the same browser as the site's images, and only on that site. Other videos don't use your browser's cookies unless you turn on **Video: Browser Cookies**. With it on, yt-dlp gets the same browser for videos that need your login. It is off by default because a site can limit an account that downloads a lot — turn it on when a video asks you to sign in. A download asked for through Raycast AI follows the same settings as the Download command, and asks before it starts; reading a video for a summary or an answer uses no cookies.

## Pick your browser

Open the extension's preferences and find **Cookies from Browser**. Pick the browser you're logged into:

Chrome, Chromium, Firefox, Safari, Edge, Brave, Opera, Vivaldi, LibreWolf, Arc, Zen, Floorp, or **Custom**.

That's it for most people — the extension finds the right profile automatically.

If the browser isn't installed (or hasn't been opened yet, so it has no cookies on disk), the download stops with a toast like _"No Arc profile with cookies was found"_. Install/open the browser, or switch to **Custom**.

## macOS: Chrome-family browsers and the Keychain

On macOS, Chrome, Chromium, Edge, Brave, Opera, Vivaldi and Arc encrypt their cookies with a key that the browser keeps in your Keychain (for example _"Chrome Safe Storage"_). To read those cookies, gallery-dl asks macOS for that key, and macOS shows a prompt where you choose **Allow** or **Deny**. The Downloader itself never reads or writes the Keychain, and nothing is asked unless you pick one of these browsers.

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
