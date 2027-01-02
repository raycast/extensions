# QR Scanner

Scan QR codes on your screen without picking up your phone. Select an area, and QR Scanner reads every code in it, recognizes what each one holds, and offers the right actions: open the link, join the Wi-Fi network, copy the 2FA code, save the contact, and more.

## Commands

**Scan QR Code** shows the selection crosshair. Drag over the QR code, or press Esc to cancel. This is the command to give a hotkey.

**Scan QR Code from Clipboard** reads the image on the clipboard. If there is none, it reads the images selected in Finder. Use it for QR codes in emails, documents, or screenshots you already took.

**QR Codes** shows the result right after a scan. Open it yourself to browse your history.

## What it understands

| Code | Enter action | Other actions |
| --- | --- | --- |
| Link | Copy Link or Open in Browser | Copy Domain |
| Wi-Fi | Copy Password | Join Network, Copy Network Name |
| 2FA | Copy Code | Open in Password Manager |
| Contact | Save to Contacts | Copy Name, Phone, Email |
| Email | Open in Mail | Copy Address |
| SMS | Open in Messages | Copy Number, Copy Message |
| Phone | Call | Copy Number |
| Location | Open in Maps | Copy Coordinates |
| Event | Add to Calendar | Copy Title |
| App link | Open in the app that handles it | Copy Link |
| Text | Copy Text | Paste to Front App |

A single capture can hold several QR codes. They are listed from top to bottom.

## Link safety

Links show the site's icon and whether they use HTTPS. Plain HTTP links show an orange unlocked icon.

Links whose domain has Cyrillic or Greek letters that look like Latin ones, such as `аpple.com`, show an orange warning. They are never opened automatically.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Browser | Default browser | Browser used to open links |
| Enter Action for Links | Copy Link | What Enter does on a link |
| When One Code Is Found | Show Result | Show the result, or run the Enter action right away |
| History Size | 100 | Number of codes to keep. Off turns history off |
| Keep 2FA Codes in History | Off | Saves the 2FA secret key on this Mac |

When a code is not saved, the result tells you why and offers the setting that changes it.

## Permissions

Raycast needs Screen Recording permission to see your screen. If it is missing, QR Scanner opens the right page in System Settings.

## Privacy

- Captures are saved to a temporary file and deleted right after decoding. Your screenshot settings are not changed.
- History stays on your Mac, in Raycast's local storage.
- 2FA codes are not saved unless you turn it on.
- The only network requests are for link favicons.

## Tips

- Holding Control while selecting sends the capture to the clipboard. Run Scan QR Code from Clipboard to read it.
- Light QR codes on dark backgrounds work too.
