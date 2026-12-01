# Reddit

Browse Reddit feeds, search posts and subreddits, read nested comment threads, vote, save, reply, and manage your inbox, saved items, subscriptions, and session directly from Raycast on Windows and macOS.

## Commands

- **Browse Feed**: Browse **Home** (when signed in), **Popular**, **All**, pinned subreddits, subscribed communities, or any custom subreddit (including multi-subreddits such as `rust+typescript`). Switch sort orders (`Hot`, `New`, `Rising`, and `Top` by day/week/month/year/all time), preview posts in the split detail pane, and push into a full **Post & Comments Thread** reader with Load More Comments, author profile lookup, voting, saving, and replies.
- **Search Reddit**: Search posts across all of Reddit or scope to a specific subreddit (either via **Scope Search to Subreddit** or by typing `r/subreddit query` directly in the search bar), filter by relevance/top/newest and time window, discover popular communities, and look up subreddits with typeahead autocomplete.
- **Inbox & Saved**: Personal authenticated hub for viewing **Inbox (All)**, **Unread**, **Comment Replies**, **Direct Messages**, **Saved Items**, **Upvoted Items**, and **Subscribed Subreddits**. Jump directly to parent threads, reply to comments, mark individual or all inbox items read, unsave or remove upvotes, and manage subscriptions.
- **Account & Session**: Inspect active session status (anonymous vs. authenticated) and locally decoded `token_v2` / `reddit_session` expiry without network calls, run a live verification check (`/api/v1/me`), refresh access tokens, save or clear encrypted session cookies, and clear cached public data.

## Anonymous vs. Signed-In Setup

Public feeds (`Popular`, `All`, public subreddits), search, post threads, and user profiles work without signing in whenever Reddit permits anonymous access on your network.

Sign in with session cookies from **any desktop browser** (Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, LibreWolf, etc.) to unlock **Home**, **Inbox & Saved**, **Subscriptions**, voting, saving, replying, and reliable access on networks where Reddit restricts anonymous requests:

1. **DevTools `Cookie` Header (Any Browser)**: Sign in to `reddit.com`, open DevTools (`F12`) -> **Network**, click any `reddit.com` request, copy the full `Cookie` request header value (with or without the `Cookie:` prefix), and paste it in **Account & Session -> Save or Update Session Cookies** or in **Extension Preferences -> Session Cookies**.
2. **Cookie-Editor JSON (Any Browser)**: Export your `reddit.com` cookies as JSON from Cookie-Editor and paste the JSON array (or a key-value JSON object such as `{"reddit_session": "...", "token_v2": "..."}`).
3. **Netscape `cookies.txt` Export**: Export `reddit.com` cookies in Netscape `cookies.txt` format (`#HttpOnly_` lines supported) and either paste the contents in **Account & Session** or point **Extension Preferences -> Cookie File Path** to the file.
4. **Direct Tokens**: Paste a bare `reddit_session` value or `token_v2` JWT directly in the dedicated masked fields of **Account & Session**.
5. **Optional Custom User-Agent**: If Reddit rejects cookie requests on your network, copy `navigator.userAgent` from your browser's DevTools Console into **Extension Preferences -> Custom User-Agent**.

## Preferences

| Preference            | Default                                  | Description                                                                                                                   |
| --------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Session Cookies**   | _(empty)_                                | Optional Reddit cookies or tokens (`Cookie:` header, Cookie-Editor JSON, Netscape `cookies.txt`, or `token_v2`).              |
| **Cookie File Path**  | _(empty)_                                | Optional exported JSON or Netscape `cookies.txt` file used when cookies are not set in **Account & Session** or preferences.  |
| **Custom User-Agent** | _(empty)_                                | Optional User-Agent header matching your desktop browser when sending session cookies.                                        |
| **Default Feed**      | Auto (Home when signed in, else Popular) | Initial feed opened by **Browse Feed** (`Auto`, `Home`, `Popular`, or `All`).                                                 |
| **Default Sort**      | Hot                                      | Default sort order in **Browse Feed** (`Hot`, `New`, `Top`, or `Rising`).                                                     |
| **Pinned Subreddits** | `programming, technology, news, worldnews` | Comma-separated subreddits pinned in the **Browse Feed** dropdown for quick switching.                                      |
| **NSFW Content**      | Disabled                                 | Allow 18+ / NSFW posts and subreddits in feeds and search results.                                                            |

## Keyboard Shortcuts

- **Toggle Detail Preview**: `Cmd+Shift+P` (macOS) / `Ctrl+Shift+P` (Windows)
- **Sort Order Menu** (Browse Feed): `Cmd+Shift+O` / `Ctrl+Shift+O`
- **Jump to Subreddit** (Browse Feed): `Cmd+Shift+G` / `Ctrl+Shift+G`
- **Scope Search to Subreddit** (Search Reddit): `Cmd+Shift+F` / `Ctrl+Shift+F`
- **Upvote / Downvote** (signed in): `Cmd+Shift+U` / `Ctrl+Shift+U` and `Cmd+Shift+D` / `Ctrl+Shift+D`
- **Save / Unsave** (signed in): `Cmd+Shift+S` / `Ctrl+Shift+S`
- **Reply** (signed in): `Cmd+Shift+R` / `Ctrl+Shift+R`
- **Mark Read / Unread** (Inbox): `Cmd+Shift+M` / `Ctrl+Shift+M`

## Privacy & Security

- **Encrypted Credential Storage**: Session cookies saved via **Account & Session** are stored exclusively in Raycast's encrypted `LocalStorage`, and the **Session Cookies** preference uses an encrypted password field. Cookies, access tokens, and private inbox items are never written to Raycast's plaintext disk `Cache`.
- **No Silent Browser Scraping**: The extension never reads browser SQLite databases or system keychains automatically; credentials are always provided explicitly by you.
- **Safe Write Handling**: Mutating requests (voting, saving, replying, subscribing, marking messages read) are never automatically replayed on uncertain network timeouts. Destructive actions (**Clear Saved Session**, **Unsubscribe**, and **Mark All as Read**) always prompt for confirmation first.
- **Automatic Token Renewal**: When `reddit_session` is supplied, short-lived `token_v2` bearer tokens are refreshed automatically before expiry without exposing raw tokens in the UI or error messages.
