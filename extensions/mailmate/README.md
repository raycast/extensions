# MailMate

Search, read and write mail with [MailMate](https://freron.com) from Raycast.

## Commands

- **Search Mail**: search your mail by subject, sender, recipient or mailbox. Choose one account or one mailbox in the dropdown. The detail panel shows the message. Press Enter to open it in MailMate, or ⌘⇧R to reply in MailMate.
- **Show Inbox**: the newest messages of the inbox you choose in the dropdown, or of all inboxes. The extension keeps your choice for the next time. Type to filter the messages of that inbox.
- **Compose Mail**: write a message in Markdown and add attachments. MailMate opens the message so that you can check it and send it. Raycast never sends mail.
- **Search in MailMate**: show MailMate's main window searching for your text.
- **Recent Mail in Menu Bar**: the newest messages of your inboxes in the menu bar.

In Search Mail and Show Inbox, use **Sort By** (⌥⌘S) to sort newest first, oldest first, by sender or by subject. Each command keeps its order for the next time.

## Search keywords

Search Mail and Show Inbox accept keywords. Press ⌘/ in either command to see this list.

| Keyword | Finds |
| --- | --- |
| `from:ana` | sender name or address |
| `to:` `cc:` `subject:` | that field only; use quotes for spaces: `from:"Ana Pérez"` |
| `has:attachment` | messages with attachments |
| `in:inbox` `in:arch` | mailboxes with a name part that starts with the text |
| `account:gmail` | accounts whose address contains the text |
| `after:2026-11-01` `before:2026-12` | from the start of a day, month or year (`after:`), or before that start (`before:`) |
| `newer_than:7d` `older_than:2m` | age in days (d), weeks (w), months (m) or years (y) |
| `-word` `-from:shop` | a minus excludes |

All parts must match. An unknown keyword, such as `re:`, is searched as text.

`has:attachment` finds messages with a part marked `Content-Disposition: attachment`. Inline images do not count. Only messages whose headers allow attachments (`multipart/mixed`, or `X-MS-Has-Attach: yes`) are read for this, so the first index stays short. A paperclip marks the messages that match.

## Widget

- **Recent Mail**: the newest messages of your inboxes. Set an account in the widget preferences to show one inbox only.

## How it works

MailMate keeps a copy of every message it syncs as a file on your Mac. The extension reads those files and never changes them. It keeps an index of the message headers in a SQLite database in its own support folder, with a full-text index for search, so that searches are fast and large mailboxes do not fill the extension's memory. The first run reads all headers once, newest first, so that recent mail shows after a moment. After that, only mailbox folders that changed are read; **Update Mail** (⌘R) checks every message.

MailMate does not save which messages are read in those files, so Recent Mail shows the newest messages, read or not.

## Preferences

- **MailMate Messages Folder**: leave it empty to use MailMate's own folder (`~/Library/Application Support/MailMate/Messages/IMAP`). Set it if your messages are somewhere else.
- **Account** of **Recent Mail in Menu Bar**: the email address of one account, to show only its inbox in the menu bar. Leave it empty to show the inboxes of all accounts.
- **Account** of the **Recent Mail** widget: the same choice for the widget. The widget and the menu bar each have their own setting.
