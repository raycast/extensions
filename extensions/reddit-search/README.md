# Reddit Search

Search Reddit posts and subreddits, browse feeds, read nested comment threads, and manage your inbox directly from Raycast — using Reddit's public Atom RSS feed without login, or full official Reddit OAuth2 when signed in.

## Commands

- **Search Reddit** — search posts across Reddit. Sort by Relevance, Hot, Top, Latest, or Comments; preview inline, open a full post, read the comment thread (`⌘⇧T` / `Ctrl+Shift+T`), or open on Reddit. Recent searches and favorite subreddits are one keystroke away.
- **Search Subreddits** — find subreddits by name, favorite them for quick access, and jump into one to search its posts or open it on Reddit.
- **Quick Search Subreddit** — a no-view command: enter a subreddit (`macapps`, `r/macapps`, or a pasted URL) and optional search terms to open a subreddit-restricted search on Reddit in your browser.
- **Browse Feed** — browse Popular, All, Home (when signed in), your favorite subreddits, subscribed communities, or jump to any `r/subreddit` (`⌘G` / `Ctrl+G`). Sort by Best, Hot, New, Rising, or Top by time range, inspect subreddit info and author profiles, and read full comment threads.
- **Inbox & Saved** — sign in to view your Reddit inbox (All, Unread, Comment Replies, Direct Messages), Saved items, Upvoted items, and Subscribed Subreddits, with reply, mark-read, unsave, and unsubscribe actions.
- **Reddit Account** — connect your Reddit account via official Reddit OAuth2, inspect token status, verify karma/scopes/rate limits, refresh tokens, clear the public RSS cache, or sign out and revoke tokens.

## How It Works

### Works Immediately Without Signing In (Public Atom RSS)

Because [Reddit restricted anonymous access to its JSON API](https://www.reddit.com/r/modnews/comments/1tq9vxo/protecting_communities_from_scrapers_and_platform/), unauthenticated search, subreddit lookup, public feed browsing (`Popular`, `All`, public subreddits), and basic thread reading use Reddit's official public **Atom (RSS) feed**.

The public RSS feed is rate limited to roughly one request per minute. To stay within it, the extension:

- Runs searches on **Enter** rather than on every keystroke, then filters loaded results locally.
- Caches public RSS results for 5 minutes (use **Refresh**, `⌘R` / `Ctrl+R`, to fetch fresh results).
- Shows a live cooldown indicator across search commands when rate limited.

### Optional Official Reddit OAuth2 Sign-In

Sign in with your own free Reddit **installed app** to unlock `oauth.reddit.com` access: personalized **Home** feed, full nested comment threads with collapsed comment loading, scores and upvote ratios, voting, saving, replying, **Inbox & Saved**, and higher official OAuth API rate limits.

1. Open [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps) and click **create another app**.
2. Choose **installed app** (no client secret is needed).
3. Set **redirect uri** to `https://raycast.com/redirect?packageName=Extension`.
4. Copy the Client ID shown directly underneath **installed app** into **Extension Preferences** -> **Reddit OAuth Client ID**.
5. Open the **Reddit Account** command in Raycast and run **Sign In with Reddit**.

### Privacy & Security

- OAuth2 access and refresh tokens are stored exclusively in Raycast's encrypted `OAuth.PKCEClient` token store — never written to plaintext `Cache` or `LocalStorage`.
- Authenticated feeds, inbox messages, saved/upvoted items, and private subreddit metadata are never written to plaintext `Cache`.
- Signing out in **Reddit Account** revokes the token via Reddit's `/api/v1/revoke_token` endpoint and clears local Raycast tokens.
- Copying direct message text uses concealed clipboard copies.

## Preferences

- **Number of results to fetch (1–100)** — how many results to fetch per search (default `50`).
- **Debug Logging** — enable detailed console logs for troubleshooting.
- **Reddit OAuth Client ID** — optional installed app Client ID from `reddit.com/prefs/apps` for official OAuth2 sign-in.
- **Default Feed** — initial feed opened by **Browse Feed** (`Popular`, `All`, or `Home`).
- **Default Feed Sort** — default sort mode for **Browse Feed** (`Hot`, `New`, `Top`, or `Rising`).
- **NSFW Content** — include NSFW (18+) posts when browsing feeds via OAuth2.
