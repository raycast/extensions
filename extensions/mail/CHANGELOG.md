# Mail Changelog

## [Fix Gmail Inbox AI Tools] - 2026-12-02

- Fix `read-inbox-emails` and Inbox-filtered search missing Gmail inbox messages and timing out. Inbox membership now uses the Envelope Index `labels` table for label-backed accounts (Gmail stores messages under All Mail, not `INBOX.mbox`).

## [Save Mail as File] - 2026-11-23

- The new Save Mail as File command copies the first selected Apple Mail message as an EML file, including its raw source and attachments.
- The Save Exported Emails preference controls whether the file is also saved to the configured folder. Saving is enabled by default, and existing files are preserved with numbered filenames.
- Clipboard-only exports keep one subject-named backing file in the extension's support directory. Each export replaces a matching filename or removes the previous differently named file. The command cleans up its legacy temporary folders and displays copyable error reports.

## [Fix address search with quotes] - 2026-11-18

- Fix the List Addresses AI tool failing with an SQL error when the query contains an apostrophe, and treat `%` and `_` in the query as plain characters.

## [Improve README] - 2026-11-18

- Rewrite the README to explain what each command does.

## [Add AI Tools] - 2026-10-22

- Add paginated Inbox reading and Inbox-filtered email search.
- Add AI tools to list mailboxes, reply or forward messages, manage message status and folders, and list or save attachments.
- Improve email search and validation, message lookup, and attachment saving.

## [Skip Background Refresh When Mail Is Closed] - 2026-10-13

- The background Refresh Mail command no longer opens Mail when it is closed, so it no longer switches to Mail's assigned desktop ([#32202](https://github.com/raycast/extensions/issues/32202)). Running Refresh Mail manually still opens Mail.

## [Fix] - 2026-10-07

- Refresh mailboxes sequentially to prevent spawning hundreds of concurrent osascript processes

## [Fix] - 2026-06-15

- Fix sending composed messages when the subject or other message fields contain double quotes.

## [Improvement] - 2026-06-10

- Add option to manually set the type of a mailbox (inbox, junk, etc.), useful for non-English mail accounts

## [Add AI Tools] - 2026-06-05

- Add new AI tool `move-to-trash` to move one or more Apple Mail emails to Trash.

## [Security Fix] - 2026-03-17

- Bump lodash/lodash-es to fix prototype pollution vulnerability (CVE-2025-13465)

## [Security] - 2026-03-16

- Upgrade `mailparser` to 3.9.4 to fix DoS via uncontrolled recursion in nodemailer's addressparser (CVE-2025-14874)

## [Improvement] - 2026-01-19

- Add "Refresh" action to message actions
- Add preference to auto-fill the reply subject when replying to an email

## [Add AI Tools] - 2026-01-01

- Add new AI tool `list-account-emails` to list all available email addresses from the user's mail accounts
- Enhance `send-email` tool to allow changing the sender email address via the `from` parameter

## [Improvement] - 2025-09-19

- Reduce distraction by removing the background HUD for intermittent "Failed to refresh messages" in `Refresh Mail`; now logs to console instead.
- Standardize capitalization/copy in `Refresh Mail` to keep toasts consistent.

## [🌟 New Feature] - 2025-05-19

- 📧 Add the copy-foreground-mail-deeplink command to copy the foreground mail deeplink to the clipboard.
- 🔥 Add new AI tool to get email link

## [Fix] - 2025-05-12

- "Paste Latest OTP Code" now correctly gets the latest OTP code across multiple mail accounts.

## [New Feature] - 2025-04-30

- Add "Paste Latest OTP Code" command

## [New Feature] - 2025-04-07

- Add russian aliases for folders

## [Fix] - 2025-04-02

- Support for mail accounts with multiple sender addresses.

## [Add AI Tools] - 2025-03-21

This release turns this extension into an AI extension.

Supported tools:

- Search emails
- List addresses
- Send email

Added support for setting the default mail account, which is now used as the default in `Compose New Message` and by the AI when sending an email.

## [Improvement] - 2025-01-15

- Add preference for `See Recent Mail`: `unreadonly` to show whether only unread messages.

## [Fix] - 2024-12-10

[#15571](https://github.com/raycast/extensions/issues/15571): Properly handle the timeout error for loading messages for mailboxes and increase timeout.

## [Fix] - 2024-09-03

[#14107](https://github.com/raycast/extensions/issues/14107): Increasing the timeout for getting messages from default (10 seconds) to 30 seconds as a potential fix for loading large number of mails.

## [Fix] - 2024-09-02

Fix an issue where a mailbox name containing a comma causes an incorrect mailbox name after string splitting.

## [Update README.md] - 2024-08-31

- Update README.md

## [Fixes and Improvements] - 2024-08-14

- [#13936](https://github.com/raycast/extensions/issues/13936): Fixed See Recent Messages to factor in Message Limit.
- Visual Improvements for See Recent Messages and See Important Messages commands.
- Improved error handling for See Recent Messages and See Important Messages commands.
- Message Actions: Fixed rendering order for "See Message" and "Open in Mail" actions.
- Confirmation toast instead of HUDs to better prompt users for all no-view commands.
- Upgraded the dependencies

## [Enhancement] - 2024-04-12

Add text delimiters to multiple email addresses in the mailbox caption

## [New Feature] - 2024-03-15

Add `Move to Archive` Action on Mail list

## [Fix] - 2024-01-23

Fix an issue when the `Mark all as read` Command was opening too many Mail windows

## [Enhancement] - 2024-01-21

Performance and UI feedback improvements to the `Mark all as read` Command

## [New Feature] - 2023-12-10

Add new `Mark all as read` Command

## [New Feature] - 2023-06-19

Add support for multiple languages and email services

## [Initial Version] - 2023-06-09
