# RuTracker

Search RuTracker torrents, browse forum categories and subforums, inspect topic descriptions, comments, and torrent file lists, copy magnet links, download `.torrent` files, and manage your RuTracker bookmarks and private messages directly from Raycast on Windows and macOS.

## Commands

- **Search Torrents**: Search RuTracker (`tracker.php`) with category filtering, sorting (`Seeders`, `Date`, `Size`, `Downloads`, `Leechers`, `Title`), verified status indicators, seeders/leechers/size badges, a toggleable detail pane, topic inspection, file list browsing, `.torrent` downloads, and bookmarking.
- **Browse Forums**: Explore RuTracker's full category and forum hierarchy with instant fuzzy filtering, open any forum or subforum to browse paginated topics sorted by last post, creation date, or title, inspect topic details, view file lists, and download `.torrent` files.
- **Inspect Topic**: Look up any RuTracker topic by URL (`viewtopic.php?t=...`), numeric topic ID, 40-character BitTorrent infohash, or `magnet:` link (via optional command argument or interactive search bar). Reads live topic descriptions, polls, comments, and file lists, with automatic fallback to RuTracker's public `api.rutracker.cc` metadata API when the live forum page is unreachable.
- **Bookmarks & Messages**: Authenticated personal hub for viewing and removing RuTracker bookmarks (with confirmation prompt), reading private messages across `Inbox`, `Sent`, `Outbox`, and `Saved`, checking live session and proxy status, and managing session cookies.

## Setup & Session Cookies (Any Desktop Browser)

Public forum browsing (`Browse Forums`) and public API metadata fallback (`Inspect Topic`) work without logging in. Authenticated features (**Search Torrents**, `.torrent` downloads, **Bookmarks & Messages**, and live pages behind Cloudflare verification) require your RuTracker session cookies.

You can export cookies from **any desktop browser** (Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, LibreWolf, etc.) using any of these formats:

1. **Raw `Cookie` Header**: Open RuTracker in your browser, sign in (and complete any Cloudflare check if shown), open Developer Tools -> **Network**, select a request to `rutracker.org`, and copy the `Cookie` request header (`bb_session=...; cf_clearance=...`, with or without the `Cookie:` prefix).
2. **Cookie-Editor JSON**: Export cookies for `rutracker.org` as JSON using a browser cookie extension.
3. **Netscape `cookies.txt`**: Export cookies in standard Netscape tab-separated format (including `#HttpOnly_` entries).
4. **Bare `bb_session` Value**: Copy just the `bb_session` cookie value if Cloudflare verification is not active.

Save your cookies in any of three ways (listed in precedence order):

1. **Session & Cookie Manager**: Open **Bookmarks & Messages**, switch to **Session & Proxy Status** (or press `Cmd+Shift+U` / `Ctrl+Shift+U` from any command), and paste your cookies. Stored in Raycast's encrypted `LocalStorage`.
2. **Extension Preferences (`Session Cookies`)**: Paste your cookies into the encrypted password field in Extension Preferences.
3. **Extension Preferences (`Cookie File`)**: Select a local JSON or Netscape `cookies.txt` file you exported from your browser. If a JSON cookie bundle includes `user_agent` (or optional HTTP/HTTPS `proxy` / `proxy_url`), the extension applies it automatically unless overridden in Extension Preferences.

> **Cloudflare `cf_clearance` Tip**: If RuTracker presents a Cloudflare check in your region, complete the check manually in your browser and copy both your updated cookies (`cf_clearance` + `bb_session`) and your browser's `navigator.userAgent` string into **Browser User-Agent** (Cloudflare binds `cf_clearance` to the matching User-Agent). This extension never automates or bypasses Cloudflare or CAPTCHA challenges.

## Preferences

| Preference | Default | Description |
| --- | --- | --- |
| **Session Cookies** | _(empty)_ | Encrypted RuTracker session cookies (`Cookie` header, Cookie-Editor JSON, Netscape `cookies.txt`, or bare `bb_session` token). |
| **Cookie File** | _(empty)_ | Optional local JSON or Netscape `cookies.txt` file containing exported RuTracker cookies. |
| **Browser User-Agent** | _(auto)_ | Optional User-Agent matching the browser used to obtain `cf_clearance` cookies. |
| **HTTP/HTTPS Proxy URL** | _(direct)_ | Optional HTTP or HTTPS proxy URL (for example, `http://127.0.0.1:7890`) used for RuTracker forum and public API requests. |
| **RuTracker Site Origin** | `https://rutracker.org` | Base HTTPS origin for RuTracker forum requests. |
| **Torrent Download Folder** | `~/Downloads` | Destination folder for downloaded `.torrent` files. |

## Keyboard Shortcuts

| Action | macOS | Windows |
| --- | --- | --- |
| Open Session & Cookie Manager | `Cmd+Shift+U` | `Ctrl+Shift+U` |
| Copy Magnet Link (Topic Detail) | `Cmd+Shift+M` | `Ctrl+Shift+M` |
| Download Torrent File | `Cmd+Shift+D` | `Ctrl+Shift+D` |
| Add Bookmark | `Cmd+Shift+B` | `Ctrl+Shift+B` |
| View Posts & Comments (Topic Detail) | `Cmd+Shift+T` | `Ctrl+Shift+T` |
| Copy Infohash (Topic Detail) | `Cmd+Shift+H` | `Ctrl+Shift+H` |
| Sort Results (Search Torrents) | `Cmd+Shift+S` | `Ctrl+Shift+S` |
| Toggle Detail Pane (Search Torrents) | `Cmd+Shift+I` | `Ctrl+Shift+I` |
| Open RuTracker in Browser | `Cmd+Shift+G` | `Ctrl+Shift+G` |
| Refresh | `Cmd+R` | `Ctrl+R` |

## Security & Privacy

- **Encrypted Cookie Storage**: Session cookies are stored exclusively in Raycast's encrypted `LocalStorage` or encrypted Extension Preferences and are never persisted to Raycast's plaintext `Cache`. Plaintext `Cache` holds only the public forum category directory and non-sensitive recently inspected topic IDs/titles.
- **No Browser Database Scraping**: This extension never reads local browser SQLite databases, profile folders, or OS keychains. All cookies are explicitly supplied by you.
- **No Anti-Bot / CAPTCHA Bypass**: Requests use native Node.js HTTP/HTTPS transport (with optional HTTP/HTTPS proxy tunneling) and `windows-1251` encoding. If Cloudflare requires verification, the extension surfaces an actionable message so you can complete the check manually in your browser.
- **Safe Mutations & Secret Redaction**: Destructive actions (**Remove Bookmark**, **Clear Saved Cookies**, **Clear Recent History**) always require confirmation, mutating `POST` requests are never auto-replayed after socket connection, and sensitive session tokens, CSRF tokens, and proxy credentials are scrubbed from error messages.
