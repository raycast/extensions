# 4PDA

Search 4PDA forums, browse categories and topics, read tech news and DevDB hardware specifications, and manage your favorites, mentions, and QMS private messages directly in Raycast.

## No Sign-In Required for Public Content

Public forum categories, subforums, topics, post reading, user profiles, tech news feeds, article reading, site search, and DevDB device specifications work immediately with zero setup or external binaries.

## Commands

- **Search Forum**: Search 4PDA forum topics and posts with sort options (relevance, newest, oldest) and an optional forum scope filter, switch to public Site & News Search without signing in, or paste any `4pda.to` topic link to jump straight into the paginated Topic Reader.
- **Browse Forums**: Explore the 4PDA forum index by category or switch to the full subforum tree, browse paginated forum topics with sorting, and open the Topic Reader to read posts, view pinned headers, toggle spoilers, inspect author profiles, reply, vote on post karma, change reputation, or bookmark topics.
- **News & Devices**: Browse the latest 4PDA tech news by category (`All News`, `News`, `Articles`, `Reviews`, `Software`, `Games`), search news articles, read full articles with top comments, or switch to **DevDB Device Search** to inspect grouped smartphone and device hardware specifications.
- **My 4PDA**: Check verified live session status and unread counts, manage **Favorites** (all and unread), read **Mentions**, browse **QMS Private Messages** (read conversations, reply, or start new threads), and configure encrypted session cookies.

## Optional Authentication (Any Desktop Browser)

Sign-in cookies are only needed for personal and authenticated features (Favorites, Mentions, QMS private messages, posting replies, karma/reputation actions, and authenticated forum search when 4PDA restricts guest search).

You can import cookies from **any desktop browser** (Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, LibreWolf, or others) using any of these formats:

1. **Raw `Cookie` Header**: Open `https://4pda.to` in your browser while signed in, open Developer Tools → **Network**, select any request to `4pda.to`, and copy the `Cookie` request header value (with or without the leading `Cookie:` label).
2. **Cookie-Editor JSON**: Export `4pda.to` cookies as JSON from a browser cookie extension.
3. **Netscape `cookies.txt`**: Export a standard tab-separated `cookies.txt` file for `4pda.to`.
4. **Direct Token Fields**: Enter `member_id` and `pass_hash` (plus optional `cf_clearance`) directly in **My 4PDA → Configure Session Cookies**.

Save your cookies either inside **My 4PDA → Configure Session Cookies** (stored in Raycast's encrypted `LocalStorage`), in the **Session Cookies** Extension Preference, or via the optional **Cookie File** preference. If Cloudflare challenges requests, include a fresh `cf_clearance` cookie from your browser and optionally set **Custom User-Agent** in Extension Preferences to match that browser's User-Agent string.

## Preferences

| Preference | Default | Description |
| --- | --- | --- |
| **Session Cookies** | _(empty)_ | Optional encrypted password preference accepting a raw `Cookie` header, Cookie-Editor JSON, or Netscape `cookies.txt` for `4pda.to`. |
| **Cookie File** | _(empty)_ | Optional path to a local JSON or Netscape `cookies.txt` file containing `4pda.to` cookies, used as a fallback if saved My 4PDA cookies and Session Cookies are empty. |
| **Custom User-Agent** | _(empty)_ | Optional browser User-Agent string matching your `cf_clearance` cookie when Cloudflare challenges requests. |
| **HTTP Proxy URL** | _(empty)_ | Optional HTTP or HTTPS proxy URL (`http://host:port`) used to tunnel connections to `4pda.to`. |
| **Topic Spoilers** | `Summary (Compact)` | Default spoiler display mode when reading forum posts (`Summary`, `Expand All`, or `Hide Spoilers`). |

## Keyboard Shortcuts

- **Refresh**: `Cmd+R` (macOS) / `Ctrl+R` (Windows)
- **Copy URL / Primary Copy**: `Cmd+Shift+C` / `Ctrl+Shift+C`
- **Toggle Detail Pane**: `Cmd+Shift+D` / `Ctrl+Shift+D`
- **Next / Previous Page**: `Cmd+Shift+Right` / `Cmd+Shift+Left` (`Ctrl+Shift+Right` / `Ctrl+Shift+Left` on Windows)
- **Jump to Page**: `Cmd+Shift+G` / `Ctrl+Shift+G`
- **Inspect Author Profile**: `Cmd+Shift+U` / `Ctrl+Shift+U`
- **View Pinned Header**: `Cmd+Shift+H` / `Ctrl+Shift+H`
- **Cycle Spoilers Mode**: `Cmd+Shift+S` / `Ctrl+Shift+S`
- **Reply / New QMS Message**: `Cmd+Shift+N` / `Ctrl+Shift+N`
- **Quote & Reply**: `Cmd+Shift+Q` / `Ctrl+Shift+Q`
- **Filter by Forum / Add to Favorites**: `Cmd+Shift+F` / `Ctrl+Shift+F`
- **Configure Session Cookies**: `Cmd+Shift+K` / `Ctrl+Shift+K`

## Behavior & Security

- **Pure JavaScript Transport**: Connects directly to `4pda.to` using Node's native HTTP/2 and HTTPS modules with full `windows-1251` encoding and optional HTTP `CONNECT` proxy tunneling—no external binaries or browser automation required.
- **Encrypted Credential Storage**: Session cookies are stored only in Raycast's encrypted Extension Preferences or encrypted `LocalStorage` and are never written to plaintext `Cache`. The extension never reads or scrapes local browser profile databases.
- **Safe Write Handling**: Mutating `POST` requests (topic replies, QMS messages, karma votes, reputation changes, and favorite edits) are never automatically retried after uncertain timeouts to prevent duplicate submissions.
- **Confirmed Destructive Actions**: Removing favorites, clearing saved session cookies, downvoting posts, and lowering user reputation always prompt for confirmation before proceeding.
