# ImagineArt

Generate images and short videos with ImagineArt without leaving Raycast.

> **Paid usage:** generating images and videos uses paid ImagineArt credits or a plan, charged to your ImagineArt account. See [ImagineArt pricing](https://platform.imagine.art/pricing) before you generate.

## Setup

1. Create an API key in the ImagineArt API platform.
2. Open the extension preferences and paste the key into **ImagineArt API Key**. Raycast stores it as a password preference, and the extension sends it as a Bearer token with each request.

## Commands

### Generate Image

Describe the image, pick an aspect ratio, and submit. The extension uses the `imagineart-2.0` model, waits for the generation to finish, then shows the image with actions to open it, copy its URL, or copy it as Markdown.

### Generate Video

Describe the clip, pick an aspect ratio, resolution, and duration, and optionally ask for generated audio. The extension uses the `happy-wan` model and gives you the finished video link to open or copy. Video usually takes a few minutes.

## Notes

- Generations are charged to your ImagineArt balance.
- Result links are signed and temporary. Download anything you want to keep.
- Your prompt is sent to ImagineArt when you submit a generation. Nothing is sent before that.
