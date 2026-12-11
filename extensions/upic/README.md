# uPic for Raycast

Official Raycast extension for **[uPic](https://upic.svend.cc)** on macOS.

## Commands

| Command | Description |
| --- | --- |
| **Upload Selected Files** | Uploads the currently selected files in Finder through uPic and copies the resulting URL(s) to the clipboard. |
| **Upload Files** | Pick one or more local files, choose a link format (`URL` / `Markdown`), optionally route to a named uPic destination or override with a specific Apple Shortcut, upload, and copy links. |
| **Upload Clipboard** | Triggers `upic://upload-clipboard` silently in the background. |
| **Screenshot & Upload** | Closes Raycast and triggers `upic://screenshot` with your configured uPic screenshot tool. |
| **Re-Host Image URL** | Auto-fills an HTTP/HTTPS URL from your clipboard, optionally routes to a named uPic destination, and triggers `upic://upload-url`. |

## Setup

1. Install **uPic 2.0+** for macOS in `/Applications/uPic.app`.
2. **Recommended**: Enable **Local Service** in **uPic → Settings → Integrations → AI & CLI** for direct local file uploads and named destination targeting with no Apple Shortcut required.
3. **Optional fallback / override**: When Local Service is off, add the bundled **Upload with uPic** / **通过 uPic 上传** Shortcut via **uPic → Settings → Integrations → System Automation**. Setting **Apple Shortcut Override** forces uploads through that Shortcut instead of CLI / Local Service and ignores **Destination Name**.

## Preferences

- **Destination Name**: Optional uPic destination name used directly when the `upic` CLI or Local Service is enabled (ignored when **Apple Shortcut Override** is set). Leave empty to use uPic's default destination.
- **Apple Shortcut Override**: Optional Apple Shortcut name. When set, uploads run through this Shortcut instead of the `upic` CLI or Local Service and ignore **Destination Name**. Leave empty to use CLI / Local Service (with automatic fallback to **Upload with uPic** or **通过 uPic 上传** when Local Service is off).
- **Copied Link Format**: Choose whether copied links use plain `URL` or `Markdown` format.
- **Custom Upload Script Path**: Optional override if you exported a standalone helper script instead of using `/Applications/uPic.app/Contents/Resources/upic-upload.sh`.
