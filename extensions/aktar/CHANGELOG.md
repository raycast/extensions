# Aktar Changelog

## [New Store Screenshots] - {PR_MERGE_DATE}

- The Store screenshots show the current extension

## [Token per Client] - 2026-12-10

- The check that the app is Aktar names the extension's token by its id, so Aktar versions that give each client its own token (Mac 0.29.0, Windows and Linux 0.23.0) prove themselves with this one. Older versions ignore the id and keep working

## [Custom Uploaders, More Destinations, and Stars] - 2026-12-07

- Destinations can be custom uploaders, when your Aktar has them: an HTTP server, like the ones ShareX uploads to, that names each file and sends back its link. Browse Buckets and Upload File show them with their own icon, and you can search destinations by "Custom Uploader"
- A custom uploader's files have no keys or folders, so Browse Buckets offers Upload Files instead of browsing it, Upload File hides Folder and Delete After when one is picked, and Search Uploads leaves out Copy Key, Show in Bucket, and Replace File for its uploads
- Delete Upload only shows for uploads Aktar can delete: a custom uploader's upload needs a deletion link from its server
- Create Short Link only shows for uploads whose destination has a link shortener, and Upload File hides Short Link for a destination without one. The AI tool says so instead of asking first. Aktar versions that don't tell keep offering it
- When Aktar turns a request down because a custom uploader can't do it, the toast says "Not Available for This Destination" with Aktar's message
- The AI tools tell custom uploaders apart, and the AI doesn't list their files or make temporary links for them
- The AI's short link tool takes the file's link as well as its key, so it shortens the right file when two custom uploader files share a key
- Destinations can be FTP, FTPS, SCP, Nextcloud, GitHub, Immich, pCloud, a folder, or Imgur with Aktar for Mac 0.28.0 or Aktar for Windows and Linux 0.22.0. Each shows its kind by name, with its own icon
- What Aktar says a destination can do decides what's offered: temporary links, Delete After, Browse Buckets, Folder, Rename or Move, Replace File, Copy Key, and Delete. Older Aktar versions don't say, so the kind decides, and a kind the extension doesn't know gets no temporary links, Delete After, or browsing
- Search Uploads shows each upload's star and tags (and its note and collections in the details), and Star or Unstar stars it. Aktar versions without stars say so
- Uploads synced from another device show where they came from. When their destination isn't on this device, Search Uploads leaves out Replace File, Delete Upload, and Show in Bucket
- The AI tools know the new kinds and what each destination can do, search with Aktar's search syntax (tag:, in:, is:starred, has:, type:, dest:, after:, before:), and get each upload's tags, star, and note

## [More Delete After Durations] - 2026-12-01

- Delete After offers 3, 60, 90, 180 and 365 days next to 1, 7, 14 and 30, in the Upload File form and the Delete After preference. The new durations need Aktar for Mac 0.25.0 or Aktar for Windows 0.19.0; an earlier version turns them down with its own message

## [WebDAV and SFTP Destinations] - 2026-11-30

- Destinations can be WebDAV or SFTP servers as well as S3-compatible buckets (WebDAV needs Aktar for Mac 0.23.0 or Aktar for Windows 0.17.0, SFTP Aktar for Mac 0.24.0 or Aktar for Windows 0.18.0). Browse Buckets shows each destination's kind next to its provider, with its own icon, and you can search destinations by kind
- WebDAV and SFTP destinations have no temporary links and can't delete files after a while, so Browse Buckets leaves out Copy Temporary Link and the temporary link QR codes for them, and Upload File hides Delete After when one is picked
- When Aktar turns a request down because the destination can't do it, the toast says "Not Available for This Destination" with Aktar's message, and the rest of a batch isn't tried
- The AI tools tell the kind of each destination, and the AI doesn't offer temporary links for WebDAV or SFTP destinations

## [Short Links] - 2026-10-12

- Uploads get the short link from the link shortener set up for their destination in Aktar (Shlink, YOURLS, Kutt, Dub, Short.io, or your own HTTP request), and the extension copies and pastes it like Aktar does. Show QR Code uses it too
- Search Uploads shows an upload's short link with its shortener, clicks, and last click. Copy Short Link (⌘⇧L, Ctrl+Shift+L on Windows) and Copy Original Link copy either one, and Create Short Link makes one for an upload that has none
- Upload File has a Short Link choice: the destination's setting, always make one, or keep the original link
- When a short link can't be made, the upload still works, the original link is copied, and the message says why
- Renaming or moving a file in Browse Buckets says when its short link now points to the new key, or when it couldn't be moved along
- New AI tool: ask `@aktar` for a short link to an upload. Raycast asks before the AI makes one, since the shortener sees the link
- Search Uploads finds an upload by its short link, and shows a link icon for uploads that have one

## [Security Improvements] - 2026-10-09

- Before sending its token, the extension asks the app on Aktar's port to prove it has the same token, so if Aktar isn't running and another program listens on its port, that program gets neither the token nor your files. Needs Aktar for Mac 0.18.0 or Aktar for Windows 0.11.0 or later; older versions show a message asking you to update
- Raycast asks before the AI creates a temporary link, since anyone with it can download the file, even from a private bucket. AI links last 1 hour unless you ask for longer, and 24 hours at most
- AI tools only use a destination you name exactly (its name or bucket), instead of the first one whose name contains the words
- File names from your buckets show as plain text in previews, so a crafted name can't load an image from elsewhere, and links copied as Markdown stay whole when a key has spaces or parentheses
- File names the AI reads lose control and text-direction characters, while the exact keys stay separate so the AI always asks for the right file
- The proof is checked again right before every request that carries the token, so a program that takes Aktar's port after Aktar quits is never trusted

## [Replace Files and Automatic Destination] - 2026-10-07

- Replace File (⌘⇧R, Ctrl+Shift+R on Windows) in Search Uploads and Browse Buckets: pick a new file and Aktar writes it at the same key, so every link already shared shows the new file. The link is copied again, and the list and thumbnails refresh. Needs Aktar for Mac 0.14.0 or Aktar for Windows 0.7.0; older versions ask you to update
- Upload File starts on Automatic: Aktar sends each file to the destination whose Use For claims its type or extension, else to the one selected in Aktar. Pick a destination to upload into a folder
- Search Uploads shows when an upload was replaced
- Upload Clipboard and Upload Selected Files follow Use For too, as they don't name a destination

## [Windows] - 2026-10-05

- The extension now works with Raycast for Windows and Aktar for Windows 0.1.0 or later. Connect to Aktar finds Aktar from the Microsoft Store or from the installer
- Upload Selected Files uploads the files selected in File Explorer on Windows
- Shortcuts that use ⌘ on macOS use Ctrl on Windows
- QR codes saved to Downloads leave out characters Windows doesn't allow in file names
- List icons in Search Uploads and Browse Buckets show thumbnails as soon as they arrive, where they could stay file icons. A selected image gets its thumbnail made too, like a video or PDF does. Thumbnails are made only for a file that stays selected, not for each one passed while moving through the list, and one that failed is tried again when the file is selected again

## [Thumbnails] - 2026-10-05

- Search Uploads and Browse Buckets show thumbnails made by Aktar: photos, but also videos, PDFs and documents, and files in private buckets. The preview shows the thumbnail of a file that isn't an image
- Icons no longer download each full-size image: a thumbnail is a few kilobytes. List icons only use thumbnails Aktar already has; the selected file gets one made if needed
- When thumbnails are off for a destination in Aktar, its files show file-type icons
- Needs Aktar 0.13.0 for Mac or 0.6.0 for Windows. With older versions, images show as before

## [Watched Folders] - 2026-10-03

- Watched Folders command: see the folders Aktar uploads from automatically, with their status, files waiting, uploading, or failed, their destination, and when they last uploaded. Enable or disable a folder, pause watching for 1 hour, until tomorrow, or until you resume it, show a folder in Finder, copy its path, or open Aktar's Watched Folders settings
- Toggle Watching command: pause all watched folders until you resume them, or resume them, with one keystroke
- Watched folders need an Aktar version with watched folders. Older versions show a message asking you to update

## [QR Codes and Renaming] - 2026-10-01

- Show QR Code (⌘⇧Q) in Search Uploads and Browse Buckets, for public links and temporary links. Copy the QR code image or save it to Downloads, or create a new temporary link (⌘R)
- Name field in Upload File: upload a single file under a different name, keeping its extension
- "Already uploaded" when Aktar finds the same file already in the destination and copies its existing link instead of uploading it again (Aktar 0.10.0 or later). Batch messages count only the files actually uploaded
- WebP and AVIF image conversion, `{md5}` and `{sha256}` file names, and files larger than 5 GB are handled by Aktar 0.10.0 for Mac and Aktar 0.3.0 for Windows, with no extension settings needed

## [Delete After] - 2026-09-30

- Delete After option (1, 7, 14, or 30 days) for Upload Clipboard, Upload Selected Files, and Upload File. Aktar puts the file under a `tmp/` folder whose bucket lifecycle rule deletes it on schedule. Needs Aktar 0.5.0 or later
- Search Uploads shows when an expiring upload will be deleted
- Clearer messages when auto-delete isn't set up for the destination yet, with a shortcut to Aktar's settings

## [Initial Version] - 2026-09-28

- Upload Clipboard, Upload Selected Files, and Upload File commands
- Search Uploads with previews, copy formats, and delete
- Browse Buckets: folders, public and temporary links, rename, move, delete, new folder, and upload into a folder
- Connect to Aktar: one-click pairing with the Aktar app
- AI tools to list destinations, search uploads, list bucket files, and create temporary links
