# Posta

Search and open your mail in [Posta](https://tarik.kavaz.org/apps/posta/), a free Gmail client for macOS, from Raycast.

## Commands

- **Search Mail**: search the mail Posta keeps on this Mac by subject, sender and preview text. Filter by account from the dropdown. Press Enter to open the message in Posta, or Cmd+Y to show a preview.
- **Unread Mail**: unread conversations in your Posta inboxes, one row each with its newest unread message. "All Accounts" matches Posta's All Inboxes.
- **Unread Mail in Menu Bar**: the number of unread conversations in the menu bar, refreshed every 5 minutes, with the latest ones one click away.
- **New Mail**: opens a new compose window in Posta. Optionally fill in To and Subject.

## Requirements

- Posta 0.2.6 or later, installed in `/Applications` or `~/Applications`, with at least one account that has synced. Download it from the [Posta page](https://tarik.kavaz.org/apps/posta/). Posta needs macOS 14 Sonoma or later.

## Preferences

- **Count accounts hidden from All Inboxes** (off by default): Posta's All Inboxes and Dock badge leave out accounts you excluded from All Inboxes, and so do Unread Mail and the menu bar count. Turn this on to include them. Picking an account in the dropdown always shows that account.

Unread counts are conversations, like Posta's Dock badge. They cover the mail Posta has synced to this Mac, so they can be lower than Posta's own count, which also includes unread conversations Gmail reports that Posta has not downloaded.

## How it works

The extension reads Posta's local mail cache on this Mac, read-only. It never changes your mail and sends nothing over the network itself. Search covers the subject, sender and the short preview Gmail provides, not full message bodies.

Opening a message hands it to Posta, which looks it up in Gmail the first time, so it needs a network connection and can take a moment.

## Troubleshooting

- **"Posta's mail cache was not found"**: open Posta, add an account and let it sync once.
- **"Posta 0.2.6 or later needed"**: update Posta.
- **A message does not open**: Posta shows "This message is no longer in Posta." when a message was removed from its cache since the list loaded. Refresh with Cmd+R.
