# ClearCaption YouTube Transcript

Get the transcript of any YouTube video right from Raycast: paste a URL (or copy one before opening the command), read it with timestamps, copy it as plain text, SRT subtitles or timestamped lines. Optional translation to any language keeps the timestamps.

Works where direct YouTube scraping gets blocked: requests run on Apify with rotating proxies.

**Paid service:** ClearCaption runs on Apify as the Actor [YouTube Transcript & Translate](https://apify.com/clearcaption/youtube-transcript-translate) with usage pricing, paid from your Apify credit: $0.005 per video with captions, videos without captions are free. AI translation costs extra: $0.005 per started 10 minutes of video (a 1-hour video with AI translation costs $0.035); translation from YouTube's own caption track is free. The Apify Free plan's $5 monthly credit covers about 1,000 videos without AI translation; after that you need a paid Apify plan or extra usage. See the [Actor pricing](https://apify.com/clearcaption/youtube-transcript-translate) and [Apify pricing](https://apify.com/pricing).

The command takes one video at a time: a video link or its 11-character ID. Channel, playlist and search links are not accepted.

## Setup (requires an Apify account)

1. Create an Apify account: https://console.apify.com/sign-up
2. Copy your API token from https://console.apify.com/settings/integrations and paste it into the extension preferences.

Also available as an [npm package](https://github.com/Andrii2203/clearcaption-js), a [Python client](https://github.com/Andrii2203/clearcaption-youtube-transcript) and an [MCP server / no-code actor](https://apify.com/clearcaption/youtube-transcript-translate).
