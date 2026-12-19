# Nextcloud Talk for Raycast

Send messages to existing Nextcloud Talk conversations without leaving Raycast.

## Setup

1. In Nextcloud, open **Personal Settings → Security → Devices & sessions**.
2. Create a new app password and copy it.
3. Open **Send Message** in Raycast.
4. Enter your Nextcloud instance URL, username, and app password when prompted.

Use the direct HTTPS URL of your instance, including any path prefix, for example `https://example.com/nextcloud`. The extension does not follow redirects.

## Usage

Open **Send Message**, select a person or room, write your message, and run **Send Message**. The picker shows writable conversations, with favorites first and then the most recently active. Raycast remembers the last conversation you sent a message to for each account.

Press **⌘R** to refresh conversations. If the selected conversation is no longer available, choose another recipient before sending.

Your app password is stored by Raycast as a secure password preference and is only sent to your configured Nextcloud instance.
