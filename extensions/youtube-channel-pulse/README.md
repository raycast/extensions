# YouTube Channel Pulse

A Root Search widget that charts your YouTube channel's subscribers and views over the last 30 days, with the change over the last 24 hours and an optional subscriber goal line.

## Setup

You need a YouTube Data API key and your channel.

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project (or pick one).
2. Enable **YouTube Data API v3** under **APIs & Services → Library**.
3. Under **APIs & Services → Credentials**, choose **Create credentials → API key**. Restricting the key to YouTube Data API v3 is recommended.
4. Add the widget in Raycast with **Manage Widgets**, then paste the key and enter your channel as an `@handle` or a channel ID (`UC…`, shown in YouTube Studio under **Settings → Channel → Advanced settings**).

## How it works

The API returns only current totals, so the widget saves one reading per hour on your Mac and draws the charts from that history. The charts fill in over the first few days. Readings older than 90 days are dropped.

Each refresh uses 1 unit of the API's free daily quota of 10,000.

YouTube rounds public subscriber counts, so small changes can show as `±0`. If your channel hides its subscriber count, only the views chart is shown.
