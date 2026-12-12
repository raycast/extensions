# Mipped

Browse Mipped (`mipped.com`) forums, What's New feeds, and tags, search threads and posts, read paginated discussions with polls and spoilers, and manage your direct messages, alerts, and bookmarks directly in Raycast.

## No Sign-In Required for Public Content

Public forum categories, subforums, threads, paginated post reading, What's New feeds, tags, search, and member profiles work immediately with zero external binaries or account setup.

## Commands

- **Search Forum**: Search Mipped threads and posts with sort and type filters (Posts/Threads by Newest, Relevance, Titles Only, Most Replies, or Latest Activity), scope results to any forum, toggle the preview detail pane, open full paginated discussions, or paste any `mipped.com` thread/post URL (preserving `/page-N` and `?page=N`) or thread ID to jump straight into the Thread Reader.
- **Browse Forums**: Explore Mipped forum categories and nested subforums (with fast cached public directory startup), switch to **What's New** feeds (`New Posts`, `Latest Threads`, `Latest Activity`, `Watched Threads`, `Watched Forums`) or **Popular Tags**, filter forum threads by sort order or prefix, create new threads, watch or unwatch forums, and read threads page by page.
- **Inspect Thread**: Open any Mipped thread by URL (preserving `/page-N`, `?page=N`, and post anchors), post URL, slug, or numeric ID—either via command argument, Fallback Command text, or interactive lookup—with recent public thread history, poll viewing and voting, instant spoiler mode cycling, author profile inspection, and authenticated reply, quote, like, bookmark, and watch actions.
- **My Mipped**: Check verified live session status, account statistics, and unread counts; read, reply to, start, or leave **Direct Messages**; browse and mark **Alerts** read; manage **Bookmarks** (with confirmed removal); and import or manage encrypted session cookies.

## Optional Authentication (Any Desktop Browser)

Session cookies are only needed for personal and interactive features (Direct Messages, Alerts, Bookmarks, Watched Threads/Forums, unlocked hidden content, replying, creating threads, liking posts, and voting in polls).

You can import cookies from **any desktop browser** (Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, LibreWolf, or others) using any of these formats:

1. **Raw `Cookie` Header**: Open `https://mipped.com/f/` while signed in, open Developer Tools → **Network**, select any request to `mipped.com`, and copy the `Cookie` request header value.
2. **Copy as cURL**: Right-click any `mipped.com` request in DevTools → **Copy as cURL** (supports both bash and Windows `cmd` caret-escaped format; also extracts the `User-Agent` header automatically).
3. **DevTools Request Headers**: Paste the full multi-line Request Headers block from DevTools (`Cookie:` and `User-Agent:` are extracted automatically).
4. **Cookie-Editor JSON / JSON Bundle**: Export `mipped.com` cookies as a JSON array, JSON key-value object, or JSON bundle (`{ cookies, user_agent, proxy }`).
5. **Netscape `cookies.txt`**: Export a standard 7-column tab-separated `cookies.txt` file for `mipped.com`.
6. **Direct Fields**: Enter `xf_user`, `xf_session`, and optional `cf_clearance` directly inside **My Mipped → Configure Session Cookies**.

Save cookies via **Import Cookies from Clipboard** (1-click action), **My Mipped → Configure Session Cookies** (stored in Raycast's encrypted `LocalStorage`), the encrypted **Session Cookies** Extension Preference, or the optional **Cookie File** preference. When both Cookie Manager (`LocalStorage`) and **Cookie File** are configured, the extension automatically uses whichever source was updated more recently.

If Cloudflare challenges a request, open `https://mipped.com/f/` in your browser, complete any verification there, and import fresh cookies (including `cf_clearance`) along with the matching browser User-Agent (either via a JSON bundle, `Copy as cURL`, or **Custom User-Agent** in Extension Preferences).

## Preferences

| Preference | Default | Description |
| --- | --- | --- |
| **Session Cookies** | _(empty)_ | Optional encrypted password preference accepting a raw `Cookie` header, Cookie-Editor JSON, Netscape `cookies.txt`, `Copy as cURL`, or DevTools Request Headers for `mipped.com`. |
| **Cookie File** | _(empty)_ | Optional path to a local JSON (including `{ cookies, user_agent, proxy }` bundles) or Netscape `cookies.txt` file containing `mipped.com` cookies. |
| **Custom User-Agent** | _(empty)_ | Optional browser User-Agent string matching your `cf_clearance` cookie when Cloudflare challenges requests. |
| **HTTP Proxy URL** | _(empty)_ | Optional HTTP or HTTPS proxy URL (`http://host:port`) used to tunnel connections to `mipped.com`. |
| **Thread Spoilers** | `Summary (Compact)` | Default display mode for spoilers when reading forum posts (`Summary (Compact)`, `Expand All`, or `Hide Spoilers`). |

## Keyboard Shortcuts

- **Refresh**: `Cmd+R` (macOS) / `Ctrl+R` (Windows)
- **Primary Copy (URL / Message)**: `Cmd+Shift+C` / `Ctrl+Shift+C`
- **Next / Previous Page**: `Cmd+Shift+Right` / `Cmd+Shift+Left` (`Ctrl+Shift+Right` / `Ctrl+Shift+Left` on Windows)
- **Jump to Page**: `Cmd+Shift+G` / `Ctrl+Shift+G`
- **Jump to Last Page**: `Cmd+Shift+L` / `Ctrl+Shift+L`
- **Cycle Spoilers Mode**: `Cmd+Shift+S` / `Ctrl+Shift+S`
- **Toggle Preview Pane (Search)**: `Cmd+Shift+D` / `Ctrl+Shift+D`
- **Filter Search by Forum**: `Cmd+Shift+F` / `Ctrl+Shift+F`
- **Inspect Author Profile**: `Cmd+Shift+U` / `Ctrl+Shift+U`
- **Reply / New Thread / New Direct Message**: `Cmd+Shift+N` / `Ctrl+Shift+N`
- **Quote & Reply**: `Cmd+Shift+Q` / `Ctrl+Shift+Q`
- **Like Post**: `Cmd+Shift+E` / `Ctrl+Shift+E`
- **Bookmark Post**: `Cmd+Shift+B` / `Ctrl+Shift+B`
- **Watch / Unwatch Thread or Forum**: `Cmd+Shift+W` / `Ctrl+Shift+W`
- **Vote in Poll**: `Cmd+Shift+V` / `Ctrl+Shift+V`
- **Mark All Alerts Read**: `Cmd+Shift+M` / `Ctrl+Shift+M`
- **Import Cookies from Clipboard**: `Cmd+Shift+I` / `Ctrl+Shift+I`
- **Configure Session Cookies**: `Cmd+Shift+K` / `Ctrl+Shift+K`

## Behavior & Security

- **100% Pure JavaScript Transport**: Connects directly to `mipped.com` using Node's native `http`, `https`, and `tls` modules with optional HTTP/HTTPS `CONNECT` proxy tunneling—zero external binaries or browser automation.
- **Encrypted Credential Storage**: Session cookies and rotated session cookie overlays are stored exclusively in Raycast's encrypted Extension Preferences and encrypted `LocalStorage`. Plaintext `Cache` stores only public forum category names and public recently inspected thread links—never cookies, tokens, direct messages, or alerts.
- **Concealed Clipboard Copies**: Copying direct message text, conversation links, or alert text uses Raycast's concealed clipboard mode.
- **No Browser Scraping or Anti-Bot Bypass**: The extension never reads local browser profile databases and never attempts to solve or bypass Cloudflare or CAPTCHA challenges.
- **Safe Write Handling**: Non-idempotent `POST` actions (replies, reactions, new threads, poll votes, watches, bookmarks, direct messages) are never automatically retried after uncertain timeouts or resets, and HTTP `>= 400` responses are always treated as errors.
- **Confirmed Destructive Actions**: Removing bookmarks, leaving direct message conversations, marking all alerts read, clearing saved session cookies, and clearing recent history always prompt for confirmation first.
