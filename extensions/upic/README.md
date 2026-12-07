# uPic for Raycast

Official Raycast extension for **[uPic](https://upic.svend.cc)** on macOS.

## Commands

| Command | Description |
| --- | --- |
| **Upload Selected Files** | Uploads the currently selected files in Finder through uPic and copies the resulting URL(s) to the clipboard. |
| **Upload Files** | Pick one or more local files, choose a link format (`URL` / `Markdown`) or a custom Apple Shortcut, upload, and copy links. |
| **Upload Clipboard** | Triggers `upic://upload-clipboard` silently in the background. |
| **Screenshot & Upload** | Closes Raycast and triggers `upic://screenshot` with your configured uPic screenshot tool. |
| **Re-Host Image URL** | Auto-fills an HTTP/HTTPS URL from your clipboard, optionally routes to a named uPic destination, and triggers `upic://upload-url`. |

## Setup

1. Install **uPic 2.0+** for macOS in `/Applications/uPic.app`.
2. For local file uploads (**Upload Selected Files** and **Upload Files**), add the bundled **Upload with uPic** / **通过 uPic 上传** Shortcut via **uPic → Settings → Integrations**.

## Preferences

- **Apple Shortcut Name**: Optional override to route uploads to a specific uPic Shortcut. Leave empty to auto-detect **Upload with uPic** or **通过 uPic 上传**.
- **Copied Link Format**: Choose whether copied links use plain `URL` or `Markdown` format.
- **Custom Upload Script Path**: Optional override if you exported a standalone helper script instead of using `/Applications/uPic.app/Contents/Resources/upic-upload.sh`.
