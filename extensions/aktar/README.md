# Aktar

Upload files to your own storage (S3-compatible like Amazon S3, Cloudflare R2, Backblaze B2, DigitalOcean Spaces and MinIO, a WebDAV, Nextcloud, SFTP, FTP or SCP server, GitHub, Immich, pCloud, a folder, or a custom uploader like Imgur) straight from Raycast, with [Aktar](https://getaktar.com), the free, open-source uploader for macOS and Windows.

## Requirements

- macOS or Windows
- [Aktar](https://getaktar.com) 0.18.0 or later for Mac, or 0.11.0 or later for Windows, with at least one destination added in its Settings

## Setup

1. Run **Connect to Aktar** in Raycast.
2. Click **Connect** in the dialog Aktar shows.

That's it. Connecting turns on Aktar's local API (Aktar > Settings > Integrations) and hands this extension its token. You only do it once.

Prefer to set it up by hand? Turn on **Allow local connections** in Aktar > Settings > Integrations, copy the token, and paste it into this extension's **API Token** preference.

## Commands

- **Upload Clipboard**: uploads the copied file or screenshot and copies its link.
- **Upload Selected Files**: uploads the files selected in Finder (or File Explorer on Windows) to your default destination.
- **Upload File**: pick files, a destination (or Automatic, which follows each destination's Use For in Aktar), an optional folder, when to delete them, and whether to make a short link. With a single file, the optional **Name** field uploads it under a different name (its extension is kept unless you type one); it's what replaces `{filename}` in the destination's path template.
- **Search Uploads**: search your upload history with previews, copy links as URL, Markdown, HTML, or your custom template, make or copy a short link and see its clicks, jump to a file's folder, show a QR code for the link, replace an upload's file while its link stays the same, and delete uploads. Uploads set to auto-delete show the day they go away.
- **Browse Buckets**: browse every folder and file in your buckets (not only what Aktar uploaded), copy public links or temporary links that also work for private buckets, show QR codes for either, rename, move, replace a file in place, delete, create folders, and upload into any folder.
- **Watched Folders**: see the folders Aktar uploads from automatically and what each one is doing, enable or disable them, and pause or resume watching.
- **Toggle Watching**: pauses all watched folders until you resume them, or resumes them.
- **Connect to Aktar**: pairs the extension with the app.

## WebDAV and SFTP Destinations

Destinations can also be a WebDAV server (Aktar for Mac 0.23.0 or Aktar for Windows 0.17.0 and later) or an SFTP server, when your Aktar has them. Browse Buckets shows each destination's kind next to its provider. These servers have no temporary links and can't delete files after a while, so Browse Buckets leaves out the temporary link actions for them, Upload File leaves out Delete After, and the AI doesn't make temporary links there. If Aktar turns a request down because the destination can't do it, the message says so.

## Custom Uploaders

A destination can also be a custom uploader, when your Aktar has them: an HTTP server, like the ones ShareX uploads to, that names each file and sends back its link. Its files have no keys or folders, so Browse Buckets has nothing to browse for it and offers Upload Files instead, Upload File leaves out Folder and Delete After, and Search Uploads leaves out Copy Key, Show in Bucket, and Replace File for its uploads. Delete Upload is there only when the server gave Aktar a deletion link. Short links work as usual. The AI doesn't list files or make temporary links there.

## More Destinations

With Aktar for Mac 0.28.0 or Aktar for Windows and Linux 0.22.0, a destination can also be an FTP or FTPS server, an SCP server, a Nextcloud folder, a GitHub repository, Immich, pCloud, a folder on your computer, or Imgur. Aktar says what each one can do, and the extension offers only that: temporary links and Delete After where the storage has them, Browse Buckets where its files can be listed (not SCP or Immich), Rename or Move and Delete where the server allows them. Links are always the ones Aktar gives, since for some of these (pCloud, Nextcloud share links) a file's link isn't its public base URL plus its key.

## Tags, Stars and Other Devices

With Aktar for Mac 0.28.0 or Aktar for Windows and Linux 0.22.0, Search Uploads shows each upload's star and tags, and Star or Unstar (⌘⇧S, Ctrl+Shift+S on Windows) stars it. The AI can search with Aktar's search syntax: `tag:bug`, `in:"Q4 launch"`, `is:starred`, `has:note`, `type:image`, `dest:r2`, `after:2026-11-01`, and more. Uploads synced from your other devices show where they came from; when their destination isn't on this computer, Search Uploads leaves out Replace File and Delete Upload for them.

## QR Codes

**Show QR Code** (⌘⇧Q, Ctrl+Shift+Q on Windows) in Search Uploads or Browse Buckets shows a QR code for the file's link, to open it on your phone or put it on a slide. Copy the QR code image to paste it anywhere, or save it as a PNG in your Downloads folder. In Browse Buckets you can also show a QR code for a temporary link (1 hour, 1 day, or 7 days), which works even for private buckets. **Create New Link** (⌘R on Mac) makes a fresh one when it has expired.

The QR code is made on your computer. The link is never sent to a QR service. The QR images of temporary links are removed from the extension's support folder once those links expire.

## Short Links

When a destination has a link shortener set up in Aktar (Shlink, YOURLS, Kutt, Dub, Short.io, or your own HTTP request; Aktar for Mac 0.17.0 or Aktar for Windows 0.10.0), uploads get a short link and that's what the extension copies, pastes, and shows as a QR code.

- **Search Uploads** shows an upload's short link with its shortener, clicks, and last click, when the shortener reports them. **Copy Short Link** (⌘⇧L, Ctrl+Shift+L on Windows) and **Copy Original Link** copy either one; for an upload without one, **Create Short Link** makes it with the destination's shortener and copies it.
- **Upload File** has a **Short Link** choice: the destination's setting (its "Only shorten links longer than" rule decides), always make one, or keep the original link.
- When a short link can't be made, the upload still works: the original link is copied and the message says why.
- Renaming or moving a file in Browse Buckets points its short link at the new key when the shortener can. When it can't, the message says what happened to the link.
- Deleting an upload deletes its short link too.

## Watched Folders

Aktar can upload files the moment they land in a folder you pick, such as your screenshots folder. You add folders and set their rules (destination, which files, what happens to the original) in Aktar > Settings > Watched Folders; the extension shows and controls them.

- **Watched Folders** lists every folder with its status (Watching, Paused, Disabled, Access Needed, Folder Not Found), how many files are waiting to finish writing, uploading, or failed, how many wait for you to confirm a large batch, its destination, and when it last uploaded.
- **Enable Folder** / **Disable Folder** turns one folder on or off. **Pause Watching** (⌘⇧P, Ctrl+Shift+P on Windows) pauses every folder for 1 hour, until tomorrow (midnight), or until you resume it; **Resume Watching** starts them again. Files that arrive while paused are uploaded when watching resumes.
- **Show in Finder** (File Explorer on Windows), **Copy Path**, and **Open Watched Folders Settings** (which opens that tab in Aktar).
- **Toggle Watching** pauses or resumes watching without opening a window, handy with a hotkey.

Watched folders need an Aktar version that has them. With an older one, the commands ask you to update Aktar.

## What Aktar Does for You

Uploads from Raycast go through the Aktar app, so they follow its settings:

- **Use For** (Aktar for Mac 0.14.0 or Aktar for Windows 0.7.0): a destination can claim kinds of files (images, videos, documents...) and extensions. Upload Clipboard, Upload Selected Files and Upload File on Automatic send each file to the destination that claims it, else to the one selected in Aktar.
- **Replace File** (same versions): writes a new file at an upload's key, so its link keeps working. Aktar can also clear the old version from a Cloudflare cache and run the destination's webhooks after it.

- **Already uploaded** (Aktar 0.10.0 or later): when the same file is already in that destination with the same Delete After time, Aktar doesn't upload it again and copies its existing link. The extension tells you with an "Already uploaded" message and the day the existing file is deleted, with a warning when that's not the Delete After you picked. Older Aktar versions upload the file again.
- **Image conversion**: Aktar can convert images to WebP or AVIF before uploading (Aktar 0.10.0 or later).
- **Hash file names**: path templates can use `{md5}` and `{sha256}` for names that only change when the file does.
- **Large files**: files over 5 GB are uploaded in parts automatically.

## Auto-Delete

Uploads can delete themselves after 1, 3, 7, 14, 30, 60, 90, 180, or 365 days, handy for screenshots and files you only share once. Pick a time in the **Delete After** preference (used by Upload Clipboard and Upload Selected Files, and preselected in Upload File) or in the Upload File form.

- It needs Aktar 0.5.0 or later for Mac (0.1.2 for Windows); 3, 60, 90, 180, and 365 days need Aktar for Mac 0.25.0 or Aktar for Windows 0.19.0. Auto-delete has to be set up once for the destination: in Aktar's menu bar or tray panel (**Delete after**) or the destination's settings. Until then, uploads with a Delete After time fail with a message saying so.
- It can't be combined with a folder in Upload File. Files with a Delete After time are named with the destination's path template.

## Raycast AI

Mention `@aktar` to search your uploads, list what's in a bucket, or create a temporary or short link:

- `@aktar find the invoice PDF I uploaded`
- `@aktar what's in the design folder of my Demo bucket?`
- `@aktar give me a 2-hour link to design/hero-background.jpg`
- `@aktar make a short link for the launch video I uploaded`

The AI tools never upload, move, or delete anything. A temporary link lets anyone who has it download the file, even from a private bucket, so Raycast asks you before the AI creates one. AI links last 1 hour unless you ask for longer, and 24 hours at most; for up to 7 days, use Browse Buckets. A short link is made by the link shortener set up for the destination, which may be a hosted service that sees the link and its clicks, so Raycast asks you before the AI makes one. Name destinations exactly as Aktar shows them.

## Preferences

- **Copy Format**: what the primary copy action and uploads put on your clipboard. By default it follows Aktar's own Output setting.
- **Delete After**: when Aktar deletes new uploads. Never by default.
- **API Token** and **Port**: only needed for the manual setup above.

## Troubleshooting

- **"Can't Reach Aktar"**: make sure Aktar is running and **Allow local connections** is on in Aktar > Settings > Integrations.
- **"Aktar Rejected the Connection"**: the token was regenerated in Aktar. Run **Connect to Aktar** again.
- **"Couldn't Verify Aktar"**: the app answering on Aktar's port couldn't prove it has your token, so the extension didn't send it. If Aktar is running, its token may have changed: run **Connect to Aktar** again.
- **"Update Aktar"**: this Aktar can't prove it's Aktar yet. Update to Aktar for Mac 0.18.0 or Aktar for Windows 0.11.0 or later.

## Privacy

Your storage credentials never leave Aktar: they stay in the macOS Keychain or Windows Credential Manager, and the extension never sees them. The extension only talks to Aktar on `127.0.0.1`, using a token Aktar generates, and only after the app on that port proves it has the same token, so another program can't collect it while Aktar isn't running, and Aktar uploads files directly to your storage. There is no Aktar server in between.
