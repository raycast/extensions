# uPic for Raycast

<p align="center">
  <strong>English</strong> · <a href="README-cn.md">简体中文</a>
</p>

Official Raycast extension for **[uPic](https://upic.svend.cc)** on macOS.

## Commands

| Command | Description |
| --- | --- |
| **Upload Selected Files** | Uploads the currently selected files in Finder through uPic and copies the resulting URL(s) to the clipboard. |
| **Upload Files** | Pick one or more local files, choose link format (`URL` / `Markdown`) or a custom Apple Shortcut, upload, and copy links. |
| **Upload Clipboard** | Triggers `upic://upload-clipboard` silently in the background. |
| **Screenshot & Upload** | Closes Raycast and triggers `upic://screenshot` with your configured uPic screenshot tool. |
| **Re-Host Image URL** | Auto-fills an HTTP/HTTPS URL from your clipboard, optionally routes to a named uPic destination, and triggers `upic://upload-url`. |

## Requirements

- macOS with **uPic 2.0+** installed in `/Applications/uPic.app`.
- For local file uploads (**Upload Selected Files** / **Upload Files**), add the bundled **Upload with uPic** / **通过 uPic 上传** Shortcut via **uPic → Settings → Integrations**.

## Installation

### Option 1: Raycast Store (Recommended)

Open Raycast → **Store**, search for **uPic**, and click **Install**.

### Option 2: Local Development Import

```sh
cd integrations/raycast
npm install
npm run dev
```
