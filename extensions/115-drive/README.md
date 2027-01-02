# 115 Drive

Browse your 115 Drive, preview files, and send magnet links to a cloud folder from Raycast on macOS. This community extension is independent of 115.

## Getting started

1. Run **Browse 115**, press ⌘K, and choose **Sign in with QR Code**. Read the session notice, choose **Generate QR Code**, then scan the QR code in the 115 mobile app. This can sign you out of another 115 web session.
2. Confirm on your phone, then select **Finish Sign-In** in Raycast. Choose **Browse Files**, then enter a folder or select a file to preview it. Search filters the items already loaded.
3. Run **Add Cloud Download**. Check the link and destination. Use ⌘D to browse folders and ⇧⌘N to create one. Confirming a new folder immediately creates it on 115. Press Return in the download form to submit the task.
4. Run **View Download Tasks** and press ⌘R to refresh. If submission times out, check the task list before trying again. Duplicate checks cover the first page only.

Cloud downloads and folder creation require a web session and the corresponding permissions on your 115 account. This extension uses 115 web endpoints that may change. Use only content you have permission to access. If a session expires, return to **Browse 115** and sign in again. If a folder becomes unavailable, choose another with ⌘D.

## Choose a cloud folder

The **Save To** field shows where 115 will save your files. Press ⌘D in **Add Cloud Download** to open the last folder you selected for this account. You can keep that destination for later downloads by pressing Return in the download form.

| In the folder picker        | Action                                                     |
| --------------------------- | ---------------------------------------------------------- |
| Return on a folder          | Open the folder                                            |
| ⌘↑                          | Go up one level                                            |
| ⌘↵ on a folder              | Select it without opening it                               |
| Save to Current Folder      | Select the current folder                                  |
| ⇧⌘N                         | Name a new folder and press Return to create and select it |
| ⌘← while naming a folder    | Cancel and return to the folder list                       |
| Use Default Download Folder | Clear the saved choice and use the 115 default             |

Creating a folder and submitting a download are separate actions. Once the folder exists, the extension returns to the download form with the new destination selected. Review the link and press Return to start the download.

## Preview files

In **Browse 115**, choose **Browse Files** and press Return on a file.

| File type                                       | Preview                                             | Size limit               |
| ----------------------------------------------- | --------------------------------------------------- | ------------------------ |
| TXT, Markdown, CSV and other supported text     | Plain text in Raycast                               | 192 KiB                  |
| JPEG, PNG, GIF, WebP and other supported images | Press Return again for macOS Quick Look             | 8 MiB                    |
| PDF, DOCX, XLSX, PPTX and supported audio       | macOS Quick Look                                    | 24 MiB                   |
| Video                                           | Choose **Play Video in 115** for the 115 web player | Streaming handled by 115 |

Quick Look support depends on macOS. If a preview is unavailable, open the containing folder in 115. The browser may require a separate sign-in.

## Troubleshooting

- **Empty link field** — Copy one magnet URI containing a BTIH hash without surrounding text, or paste it manually. The extension accepts 40 hexadecimal or 32 Base32 characters for the hash.
- **Missing download** — Open **View Download Tasks** and press ⌘R. Search filters the current page. Use ⌘← and ⌘→ to page through results when available. An accepted task can still be in progress. The extension does not automatically retry an uncertain submission.
- **Expired session** — Open **Browse 115** and press ⌘K to sign in again. A new session replaces the previous one only after validation. Choose **Sign out of 115** to remove credentials from Raycast.
- **Open tokens** — Use **Import 115 Open Tokens** only with an access token and refresh token authorized for this extension. There is no built-in OAuth app ID. A successful refresh updates the stored tokens. Switch to a web session to create folders or submit downloads.

## Privacy and access

- Raycast local storage holds one session and remembers the selected folder ID and path for each account. Signing out clears local credentials. Folder choices persist until you choose the default download folder. Revoke remote access separately in 115.
- You can also import your own web session or an authorized pair of 115 Open tokens in the password fields under ⌘K. Open tokens support browsing and previews only. Never share credentials in issues or screenshots.
- Opening **Add Cloud Download** reads clipboard text once to prefill a single valid magnet link. Only the submitted link is sent to 115. No background clipboard monitoring or extension-operated server is involved.
- Quick Look uses temporary local copies. Videos open in the 115 web player. Files from cloud download tasks stay in your drive.
