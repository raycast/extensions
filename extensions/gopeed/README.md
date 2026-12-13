# Gopeed for Raycast

Send a link to [Gopeed](https://github.com/GopeedLab/gopeed), follow downloads in Root Search, and control individual transfers from Raycast.

## Setup

1. Start Gopeed. For the desktop app, follow [Gopeed’s API setup guide](https://gopeed.com/docs/dev-api). In **Settings → Advanced**, set **Communication Protocol** to TCP and bind to `127.0.0.1` on port `9999`. Set an **API Token** and restart Gopeed as directed by the app. A running Gopeed Web instance also works.
2. In Raycast, open **Gopeed** preferences. Set **Server URL** to the base address, without `/api/v1`. The default is `http://127.0.0.1:9999`. Remote connections require HTTPS.
3. Paste your **API Token** into the password field. Leave it blank if your local instance has authentication disabled.
4. Run **Manage Widgets** and select **Gopeed Downloads**.

Tested on macOS with Gopeed Web 2.0.0. Gopeed handles the transfer and chooses the destination using its own settings.

## Commands

- **Add Download** accepts HTTP, HTTPS and BitTorrent magnet links. Paste a URL or choose **Use Link from Clipboard** with ⇧⌘V. Check the link, then press ⌘↵ to add it. The clipboard is read only when requested.
- **Manage Downloads** shows the file size, progress, speed and state. Search by filename, switch filters with ⌘P, add another link with ⌘N or refresh with ⌘R.
- Select a task and press Return to pause, resume or retry it. Completed downloads with a local file path offer **Show in Finder**. A remote server's paths stay on that server.

## Widget

![Gopeed Downloads Widget showing an active transfer and a paused download](media/gopeed-widget.png)

**Gopeed Downloads** lists unfinished transfers, with running jobs first. Each row opens the matching task in **Manage Downloads**. The action menu also offers **Add Download**. A missing size hides the percentage, and paused items hide the last reported speed. A completed queue and an unreachable server have different empty states.

The visible widget and command poll every 2.5 seconds during a transfer and every 15 seconds when idle. Raycast checks the hidden widget every 30 seconds.

## Privacy and recovery

The URL is sent to the configured Gopeed instance after you submit the form. Authentication uses the `X-Api-Token` header. Redirects are disabled for API calls. The extension keeps source URLs and HTTP request metadata out of the list and widget. If submission times out, check the queue before resubmitting. The extension never retries an uncertain creation automatically.

The [icon](https://github.com/GopeedLab/gopeed/blob/v2.0.0/ui/flutter/assets/icon/icon_512.png) comes from Gopeed.

## Local development

Run `npm ci` and `npm run dev`. Validate with `npm run build`, `npm run check`, `npm run lint` and `npm test`. The client and formatting tests use mocked responses and Node.js 22.13 or later.
