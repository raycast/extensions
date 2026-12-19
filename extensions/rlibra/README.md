English | [简体中文](README.zh-CN.md)

# Rlibra

Browse 2Libra posts, comments, reactions, and rewards from Raycast.

> Rlibra is an independent, unofficial client for 2Libra. It is not affiliated with, endorsed by, or operated by 2Libra.

## Overview

Rlibra brings 2Libra into Raycast for fast, keyboard-driven reading and interaction. Anonymous browsing works out of the box. Signing in is optional and adds account identity, personalized fields, higher read quotas, reactions, and rewards.

## Features

- **Anonymous access**: browse public posts and comments without creating an API key or configuring credentials.
- **Multiple feeds**: switch between Latest, 24-hour Popular, and 7-day Popular.
- **Full-site search**: enter at least two characters to search 2Libra posts. Results paginate automatically.
- **Post details**: view Markdown content, images, emoji shortcodes, author badges, node details, tags, view counts, and access restrictions.
- **Threaded comments**: read pinned comments and nested replies with floor references, linked user mentions, circular avatars, and reaction summaries.
- **Optional 2Libra sign-in**: authenticate through OAuth 2.0 with PKCE using a local loopback callback. No backend service or client secret is required.
- **Reactions**: react to posts and comments after signing in. Each action shows its coin cost and requires confirmation.
- **Rewards**: reward posts and comments with 100 to 500 coins after reviewing the balance and confirming the amount.
- **Network compatibility**: supports direct connections, standard HTTP/HTTPS proxy environment variables, and system proxy settings on macOS and Windows.

## Commands

| Command      | Description                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Browse Posts | Browse 2Libra feeds and search results, open post and comment details, and use signed-in interaction actions. |

## Setup

No API key, client ID, or additional configuration is required.

1. Open Raycast and run **Browse Posts**.
2. Clear the search field to browse feeds, or enter at least two characters to search 2Libra.
3. Select a post to open its details, then open the comment thread when you want to read or interact with comments.
4. Open the Action Panel and choose the 2Libra sign-in action when you want to react or reward.

### Anonymous and signed-in behavior

- Anonymous browsing uses 2Libra's public read endpoints.
- Signed-in requests include your Bearer token, which can provide account-specific fields and higher read quotas.
- Reactions, coin balance checks, and rewards are available only after signing in.

## Account and OAuth

Rlibra uses a public OAuth 2.0 client with Authorization Code flow and PKCE:

- The local callback listens on `http://127.0.0.1:17654/oauth/callback`. If that port is unavailable, the extension falls back to a temporary loopback port.
- The extension contains no server component and no `client_secret`.
- Access and refresh tokens are stored in Raycast's OAuth storage, not in source files, logs, or plain-text files.
- Token refresh is automatic. When a refresh response includes a new refresh token, it replaces the stored value.
- Signing out removes locally stored tokens. You can also revoke access from the authorized applications page on 2Libra.

### Requested scopes

| Scope           | Purpose                                                                      |
| --------------- | ---------------------------------------------------------------------------- |
| `profile`       | Display the signed-in user's identity.                                       |
| `read`          | Read posts, comments, and user content with authenticated fields and quotas. |
| `interact`      | Send or remove reactions on posts and comments.                              |
| `read:economy`  | Read the current coin balance.                                               |
| `write:economy` | Submit rewards and other coin-spending interactions.                         |

Rlibra does not create posts, publish comments, or run background coin operations.

## Interactions and Coin Costs

Every coin-spending action displays the cost and requires explicit confirmation before submission.

| Action                                   | Cost             | Notes                                                                                |
| ---------------------------------------- | ---------------- | ------------------------------------------------------------------------------------ |
| Standard reaction                        | 20 coins         | No author coin credit.                                                               |
| Thumbs-up or heart reaction on a post    | 45 coins         | 24 coins are credited to the author when reacting to another user's content.         |
| Thumbs-up or heart reaction on a comment | 35 coins         | 16 coins are credited to the author when reacting to another user's content.         |
| Reward                                   | 100 to 500 coins | One reward per user per post or comment. Rewards cannot be sent to your own content. |

Reacting to your own content does not generate an author reward.

Daily spending limits are 3,000 coins per user and 20,000 coins per app. Current prices and limits follow 2Libra's published rules, and 2Libra remains the final authority for validation and balances. Coin spending is irreversible.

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
- If interaction actions are missing after an update, sign out and sign in again so 2Libra issues a token with the current scopes.

### Network requests fail

- Confirm that `2libra.com` is reachable from your network.
- Set the standard `HTTP_PROXY` / `HTTPS_PROXY` environment variables or enable the system proxy. Rlibra attempts direct and proxied connections and falls back when appropriate.
- Coin-spending operations are not repeatedly retried after an uncertain result. Reward retries reuse the same `Idempotency-Key` when 2Libra reports a pending request.

## Development

Requires Node.js and npm.

```bash
npm install
npm run dev
npm run build
npm run lint
```

Run `npm run build` before submitting changes to verify the distribution build and TypeScript checks.

### Technical notes

- Rlibra uses the 2Libra OpenAPI v1 endpoints and the OAuth token endpoint.
- API responses are parsed from the `{ c, m, d, t }` envelope, with field names matching the 2Libra documentation.
- OAuth login uses PKCE with `S256` and a loopback redirect URI. Token exchange and refresh use the public-client flow without `client_secret`.
- `GET /api/v1/me` validates the signed-in session and provides the account identity shown in Raycast.

## Support

Report bugs, request features, or review the source code at <https://github.com/Aboceder/rlibra>.

## Legal and Disclaimer

Rlibra is independently developed and operated by Aboceder. It is not affiliated with, endorsed by, or sponsored by 2Libra. This extension uses 2Libra's open API, and 2Libra is not responsible for this extension's availability, content, or data handling.

Content displayed by Rlibra is created by 2Libra users and remains the property of the original authors. You are responsible for complying with 2Libra's terms and community rules. Rlibra is intended for user-initiated browsing and interaction only.

## License

Released under the MIT License.
