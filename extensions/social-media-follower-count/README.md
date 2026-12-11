# Social Media Follower Count for Raycast

Use Raycast widgets to track follower counts for Bluesky, Mastodon, and GitHub, and subscriber counts for YouTube. Compare up to 12 accounts or show one account’s count in large text. The widgets appear in Raycast Root Search on macOS and Windows.

## Supported platforms and setup

| Platform | Count       | Example               | Setup                                                                                                                                                                                                                                                   |
| -------- | ----------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bluesky  | Followers   | `@name.bsky.social`   | Enter a Bluesky handle or profile link. No API key is necessary.                                                                                                                                                                                        |
| Mastodon | Followers   | `@name@server.social` | Enter a full handle or profile link. The server must permit public account lookup.                                                                                                                                                                      |
| GitHub   | Followers   | `raycast`             | Enter a GitHub username or profile link. No API key is necessary.                                                                                                                                                                                       |
| YouTube  | Subscribers | `@raycastapp`         | Enter a channel handle, ID, or link. Enable YouTube Data API v3 in Google Cloud. Create a key and paste it into **YouTube API key** in Raycast. [YouTube API key setup](https://developers.google.com/youtube/data/guides/authentication#prerequisites) |

## Add the widgets to Raycast

1. In Raycast Settings, select **Extensions**, then **Social Media Follower Count**.
2. Enter accounts in the field for each platform. Use commas to separate multiple accounts.
3. Open Raycast Root Search and select **Manage Widgets**. Add **Audience Overview**, **Featured Account**, or both.

## Use the widgets

- **Audience Overview** shows a list of counts. In **Configure Widget**, use **Sort by** to set the order. When you sort by count, accounts with no count appear last.
- **Featured Account** shows one large count with the platform and account name below it. The card starts with the first platform that has an account. In **Configure Widget**, you can select a different platform. If a platform has more than one account, use **Choose Account** in the widget action menu.

Select a row or the featured card to open the account in your browser.

## How often do the counts update?

Both widgets update every 30 minutes. Use **Refresh Now** in the widget action menu to update a count sooner. Move the pointer over a count to see the last update time. A clock beside the count shows that the last update failed and the widget shows the last saved count.

## Why is my YouTube subscriber count different?

YouTube rounds its public subscriber count down to three significant digits. The widget shows the count that the YouTube Data API returns. [YouTube channel statistics](https://developers.google.com/youtube/data/reference/rest/v3/channels#statistics.subscriberCount)

If the API key is missing, use **Open Google Cloud Console** in the widget action menu.

## Why is my GitHub follower count unavailable?

GitHub permits 60 API requests per hour per IP address without authentication. If GitHub reaches this limit, check the retry time in the widget. In Audience Overview, move the pointer over the count or over **Unavailable**. [GitHub API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

## Development

Run `npm ci` to install the dependencies. Run `npm run dev` to load the widgets in Raycast. The terminal shows API status, request IDs, and rate-limit information. The logs omit credentials and response bodies.

Platform logos are from [Simple Icons](https://simpleicons.org/).
