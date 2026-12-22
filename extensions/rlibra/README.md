English | [简体中文](README.zh-CN.md)

# Rlibra

Browse 2Libra, manage notifications, read and write comments, and react or reward content from Raycast.

> Rlibra is an independent, unofficial client for 2Libra. It is not affiliated with, endorsed by, or operated by 2Libra.

## Overview

Rlibra brings 2Libra into Raycast for fast, keyboard-driven reading and interaction. Anonymous browsing works out of the box. Signing in is optional and adds account identity, personalized fields, higher read quotas, notifications, comments, reactions, and rewards.

## Features

- **Anonymous access**: browse public posts and comments without creating an API key or configuring credentials.
- **Multiple feeds**: switch between Latest, 24-hour Popular, and 7-day Popular.
- **Full-site search**: enter at least two characters to search 2Libra posts. Results paginate automatically.
- **Unified details**: read post content and threaded comments in one Markdown detail, including images, emoji shortcodes, author badges, nodes, tags, view counts, and access restrictions.
- **Comments**: write top-level comments and threaded replies in Markdown, insert 2Libra emoji, and preview before posting.
- **Notifications**: view unread counts, filter notifications by type or unread status, search notification content, open related posts, and mark one or all notifications as read.
- **Notification widget**: add **Rlibra Unread** to Raycast Root Search to browse unread notifications directly; select a notification to open its related post, or open the full notification center. It refreshes whenever Raycast opens.
- **Profile**: signed-in users can open their 2Libra profile to view account details, attributes, introduction, and community counts.
- **Optional 2Libra sign-in**: authenticate through OAuth 2.0 with PKCE using a local loopback callback. No backend service or client secret is required.
- **Reactions**: react to posts and comments after signing in. Each action shows its coin cost and requires confirmation.
- **Rewards**: reward posts and comments with 100 to 500 coins after reviewing the balance. Fixed amounts are confirmed before submission; random mode rewards immediately and reports the chosen amount.
- **Network compatibility**: supports direct connections, standard HTTP/HTTPS proxy environment variables, and system proxy settings on macOS and Windows.

## Commands

| Command       | Description                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Browse Posts  | Browse 2Libra feeds and search results, read and write comments, view your profile, and interact after signing in.             |
| Notifications | View and manage your 2Libra notifications after signing in, including unread counts, filters, search, and mark-as-read actions. |

## Setup

No API key, client ID, or additional configuration is required.

1. Open Raycast and run **Browse Posts**.
2. Clear the search field to browse feeds, or enter at least two characters to search 2Libra.
3. Select a post to read its content and comments in the unified detail view.
4. To write a comment, choose **Write Comment**. To reply, react, or reward, open the Action Panel and choose **Interact...**, then select a post or comment.
5. When signed in, run **Notifications** or choose **Notifications** from the account actions.
6. When signed in, open the account actions and choose **View Profile** to view your 2Libra profile.

### Anonymous and signed-in behavior

- Anonymous browsing uses 2Libra's public read endpoints.
- Signed-in requests include your Bearer token, which can provide account-specific fields and higher read quotas.
- Notifications, comments, reactions, coin balance checks, rewards, and profile details are available only after signing in.

## Account and OAuth

Rlibra uses a public OAuth 2.0 client with Authorization Code flow and PKCE:

- The local callback uses an ephemeral loopback port with the fixed path `/oauth/callback`; the listener closes as soon as authorization completes.
- 2Libra requires an exact registered redirect URI and does not accept Raycast's shared redirect URI, so this public client uses the loopback flow.
- The extension contains no server component and no `client_secret`.
- Access and refresh tokens are stored in Raycast's OAuth storage, not in source files, logs, or plain-text files.
- Token refresh is automatic. When a refresh response includes a new refresh token, it replaces the stored value.
- Signing out removes locally stored tokens. You can also revoke access from the authorized applications page on 2Libra.

### Requested scopes

| Scope           | Purpose                                                                      |
| --------------- | ---------------------------------------------------------------------------- |
| `profile`       | Display the signed-in user's identity and profile details.                   |
| `read`          | Read posts, comments, and user content with authenticated fields and quotas. |
| `read:me`       | Read your notifications and other private account lists.                     |
| `read:economy`  | Read your coin balance and related account data.                             |
| `write:topic`   | Reserved for upcoming post creation and editing.                             |
| `write:comment` | Publish comments and replies when you submit them.                           |
| `interact`      | React to, favorite, bookmark, and follow content.                            |
| `write:economy` | Submit rewards and other coin-spending interactions.                         |
| `upload`        | Reserved for upcoming image uploads.                                         |

All scopes are requested upfront so future features do not require repeated authorization. Rlibra does not create posts, upload images, or run background coin operations. Comments, reactions, rewards, and notifications are user-initiated.

## Notifications

Signed-in users can open the **Notifications** command or choose **Notifications** from the account actions in **Browse Posts**. The list shows unread status and relative time, supports unread and type filters, searches notification content, paginates automatically, and can mark one or all notifications as read. Opening a notification marks it as read and opens the related post when available. Add the **Rlibra Unread** widget in Manage Widgets to browse unread notifications directly in Root Search; select a notification to open its related post, or choose **Open Notifications** to view the full list.

Notifications are fetched only when you open the command, show the widget, or refresh it. Rlibra does not keep a background connection or poll notifications while Raycast is closed.

## Comments and Replies

Signed-in users can write top-level comments and threaded replies. The composer supports Raycast's Markdown shortcuts, 2Libra emoji shortcodes, and a read-only preview before posting. Replies follow 2Libra's reply levels, and comments closed by the post author cannot be replied to.

Existing sign-in tokens need a new sign-in to grant the newly added scopes, including `read:me` and `write:comment`.

## Interactions and Coin Costs

Reactions and fixed-amount rewards display the cost and require explicit confirmation before submission. In random reward mode, Rlibra picks a random amount from 100 to 500 coins when you submit and rewards immediately; the success toast shows the exact amount. Coin spending is irreversible.

| Action                                   | Cost             | Notes                                                                                |
| ---------------------------------------- | ---------------- | ------------------------------------------------------------------------------------ |
| Standard reaction                        | 20 coins         | No author coin credit.                                                               |
| Thumbs-up or heart reaction on a post    | 45 coins         | 24 coins are credited to the author when reacting to another user's content.         |
| Thumbs-up or heart reaction on a comment | 35 coins         | 16 coins are credited to the author when reacting to another user's content.         |
| Reward                                   | 100 to 500 coins | One reward per user per post or comment. Rewards cannot be sent to your own content. |

Reacting to your own content does not generate an author reward.

Daily spending limits are 3,000 coins per user and 20,000 coins per app. Current prices and limits follow 2Libra's published rules, and 2Libra remains the final authority for validation and balances.

## Privacy and Security

- Rlibra sends API requests only to 2Libra over HTTPS, using the configured network proxy when one is available. Images embedded in user content may load from external hosts provided by the content author.
- There is no custom backend, analytics service, or third-party data collection.
- Login tokens are handled by Raycast's OAuth storage and are never written to application logs or source files.
- Avatar images may be cached locally by Raycast to improve display performance.
- Content is fetched only when you request it. Rlibra does not perform bulk scraping, site mirroring, or AI training.

## Troubleshooting

### Search returns no results

- Enter at least two characters. The extension does not send search requests for shorter queries.
- Anonymous search is limited to 5 requests per minute; signed-in search is limited to 20 requests per minute.

### Sign-in does not complete

- Keep Raycast and the browser window open until the callback page reports success.
- The callback server runs only while sign-in is in progress and closes afterward.
- If authorization times out or is canceled, retry from the Action Panel.
- If notification, interaction, or comment actions are missing after an update, sign out and sign in again so 2Libra issues a token with the current scopes.

### Network requests fail

- Confirm that `2libra.com` is reachable from your network.
- Set the standard `HTTP_PROXY` / `HTTPS_PROXY` environment variables or enable the system proxy. Rlibra attempts direct and proxied connections and falls back when appropriate.
- Coin-spending operations are not repeatedly retried after an uncertain result. Reward retries reuse the same `Idempotency-Key` when 2Libra reports a pending request.
- Comment submissions reuse the same `Idempotency-Key` when retrying an unchanged draft.

## Support

Report bugs, request features, or review the source code at <https://github.com/Aboceder/rlibra>.

## Legal and Disclaimer

Rlibra is independently developed and operated by Aboceder. It is not affiliated with, endorsed by, or sponsored by 2Libra. This extension uses 2Libra's open API, and 2Libra is not responsible for this extension's availability, content, or data handling.

Content displayed by Rlibra is created by 2Libra users and remains the property of the original authors. You are responsible for complying with 2Libra's terms and community rules. Rlibra is intended for user-initiated browsing and interaction only.

## License

Released under the MIT License.
