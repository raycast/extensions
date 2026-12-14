# 550W Watermark & Text Eraser

Remove text and watermarks from images, erase video subtitles, or resolve a supported video share link.

## Setup

Open **Process Media** and choose **Connect 550W Account**. To use an API key instead, select **API Key** in extension preferences and enter your [key](https://eraser.550wai.com/api/) and matching User No.

## Usage

1. Choose an action. Select one PNG, JPEG or WebP image (up to 50 MiB), an MP4 or MOV video (up to 200 MiB), or paste a single supported share link.
2. For video, leave the rectangle empty for full-frame processing or enter a region as `[x1,y1,x2,y2]` in pixels. In API Key mode, use videos from 1 second to 30 minutes, up to 1920 × 1080 or 1080 × 1920. The extension checks duration and dimensions after upload.
3. Review your [credits](https://eraser.550wai.com/purchase/), select **Approve Credit Usage**, then submit. Uploads and processing requests go to `www.550wai.cn`.
4. Check the task status and choose **Open Result** when processing finishes.

If a submission times out, keep the original operation ID. With OAuth, use **Recover Original Operation**. With an API key, check your account history for a task ID. Submitting again with a new ID may incur another charge.
