# Messages Changelog

## [Smarter AI Tools] - {PR_MERGE_DATE}

- Merged the 4 AI tools into 3 so Raycast AI picks the right one more often: `get-messages`, `get-chats` and `send-message`. The old tool names are gone. Message counts moved into `get-chats`, and `get-messages` also searches by keyword.
- The AI can now use a person's or group's name directly in `get-messages` and `send-message`. Before, it had to look the chat up first. If a name matches several chats, nothing is sent and the AI asks which one you mean.
- Messages in group chats now show who actually wrote them. Before, every incoming message showed the group's name or all of its participants.
- Replies now point to the message they really answer. Before, a lot of messages showed unrelated reply context, sometimes a tapback.
- Tapbacks now appear as reactions on the message they belong to, with who reacted.
- Dates are in your local time with the weekday, and the AI gets the current time and time zone, so "yesterday" or "last week" resolves correctly. Before, dates were in UTC.
- Edited and unsent messages are flagged, and group events (someone joined, left or renamed the group) are shown as events instead of empty messages.
- Unnamed group chats now show up, named by their participants, and the AI can read them. Group participants and chats show contact names instead of raw phone numbers.
- Keyword search ignores accents (so `szabadsag` finds `szabadság`) and no longer matches words like `read` or `me` by accident. It is also much faster for rare words.
- Added a Chats search to the `@` menu of AI Chat, so you can pick a chat and give its latest messages to the AI.
- Sending through AI now only needs a recipient and the text, and the confirmation shows the resolved name and number.
- AI instructions and evals now live in `ai.yaml`. The instructions tell the AI to read the chat before replying to something someone said.
- Updated `@raycast/api` to 2.x and `@raycast/utils` to 2.3, and added the Communication category.

## [Improve Paste Latest OTP Code] - 2026-12-08

- Check the plain message text when a message has no rich body, so codes in some SMS are found.
- Add a `Paste Method` preference: Paste, Type as Keystrokes, or Copy Only.
- Show a HUD after pasting, typing, or copying an OTP code.
- Show separate errors for no recent messages, no code found (with the latest sender), and copy or paste failures.

## [Fix Send Message] - 2026-11-07

- Keep saved contacts searchable when their recent chats are missing contact names.
- Keep the recipient selected when opening Send Message from a quicklink.
- Pass message text to Messages intact, including emoji, quotation marks, and line breaks.

## [Fix Paste Latest OTP Code] - 2026-11-07

- Recognize codes followed by punctuation and prefer them over card endings, reference numbers, and phone numbers.
- Skip numbers that are too long and keep looking for a recent code.

## [AI Message History and Activity] - 2026-08-31

- Add stable cursor pagination, date and unread filters, attachment metadata, and plain-text fallback to AI message search
- Add an AI tool for overall and per-chat sent/received activity
- Use stable chat IDs for existing-conversation sends and report AppleScript send failures accurately
- Add unread filters and message-activity date ranges to AI chat search
- Search a cached full Contacts catalog when an AI request names someone without a recent conversation

## [Faster chat and recipient search] - 2026-07-10

- Show cached Send Message recipients immediately, grouped under `Recents` and `Contacts`
- Keep Open Chat focused on existing conversations

## [Bug Fixes & Improvements] - 2026-07-01

- Fix contacts showing only a phone number instead of their name
- Show contacts identified by an email address in chats and message filters
- Load contacts faster and stop re-fetching them while searching
- Show cached contact names instantly when reopening commands

## [Bug Fixes & Improvements] - 2026-06-10

- Add `before` pagination cursor to load older messages in AI chat
- Show contact name and photo when chat uses an email address instead of a phone number
- Fix missing `await` on async calls (`showFailureToast`, `open`, `launchCommand`, `showToast`)
- Fix AI instructions — skip message history fetch for simple sends
- Remove deprecated AI model
- Remove unused SQLite dependency from Swift package
- Update packages
- Exclude tapbacks and reactions from message results to reduce noise in AI context
- Add reply-context (`replyingTo`) to messages — shows the text of the message being replied to when a message explicitly targets a non-adjacent earlier message
- Return AI tool messages in chronological order (oldest first) with consecutive duplicate reply-context stripped
- Improve AI instructions with message data format documentation and pagination guidance

## [Fix chat list memory usage] - 2026-05-28

- Limit the initial chat lookup to the 50 displayed conversations before loading contact details.

## [Performance Optimizations] - 2025-11-05

- Added "Load Contact Photos" preference to disable contact photo loading
- Optimized contact fetching to use a single batch query instead of per-phone-number queries
- Added phone number normalization for better matching
- Removed email addresses from Contact type

## [Spam and Unknown Sender Filtering] - 2025-10-03

- Added backward-compatible support for the `is_filtered` field to filter spam and unknown sender messages
- Added "Filter Out Spam" extension-level preference to hide messages marked as spam
- Added "Filter Out Unknown Senders" extension-level preference to hide messages from unknown senders
- Filters apply across My Latest Messages, Unread Messages, and AI tools
- Filter status values documented as constants for maintainability

## [Start New Chat on No Results] - 2025-07-09

When a search in Open Chats returns no matching chats and the input consists solely of valid phone-number characters, display a "Start New Chat" action to open the Messages app with the entered number.

## [Support for Hyphenated OTP Codes] - 2025-07-09

Added detection for OTP codes formatted with hyphens (e.g. 123-456), requiring at least 3 digits on both sides.

## [Docs: Add note about automation permissions] - 2025-07-01

Added a note about automation permissions for Raycast in the README.md file.

## [Fix OTP Code Parsing for Messages with colons in the message body] - 2025-05-30

Fixed an issue where OTP codes with colons in the message body were not being parsed correctly.

## [Fix OTP Code Parsing for Messages with Special Characters] - 2025-05-08

Fixed issues with wrong number being parsed by adding additional common characters the regex and adding a bit more logic to select the largest OTP from the filtered list.

## [Added Keyword] - 2025-02-26

Added a "2FA" keyword for improved discovery

## [✨ AI Enhancements] - 2025-02-21

## [Fix `Paste Latest OTP Code` Command for Phone numbers] - 2025-02-10

Added a number filter for OTP Code messages that include phone/cellular numbers that should not be used as OTP Codes for this command.

## [Direct link to System Settings] - 2025-01-19

Added a direct link to System Settings when full disk access is required for the `Paste Latest OTP Code` command.

## [Add `Paste Latest OTP Code` command] - 2024-10-11

Automatically finds and pastes the most recent one-time password (OTP) from your messages.

## [Fix heap memory errors] - 2024-10-09

Fixes a crash issue that could occur when the user has too many contacts.

## [Big Update] - 2024-10-08

This big update brings you new commands and a lot of useful improvements to the extension.

- **New `My Latest Messages` command**: Check in on your latest messages. Play audio messages, or open images & videos from there. Reply to these messages by yourself or using AI.
- **New `Open Chat` command**: Quickly open your most recent chats in the Messages app. Go even faster by creating quicklinks to these recent chats.
- **New `Unread Messages` command**: Display your unread messages in the menu bar to stay on top of them.
- **Rework `Send Messages` command**: It uses your latest chats instead of your contacts. This now makes it possible to send SMS messages to your contacts.

## [Close the Messages app] - 2024-08-12

- Closing the Messages app if it wasn't open before to keep your dock clean.

## [Quicklinks and permissions] - 2024-07-16

- **Messages Quicklinks:** Users can now create address quicklinks directly in the Messages app.
- **Permission Request:** The extension will now ask for permission to access your contacts. If permission is denied, a clear error message will be displayed.

## [Close Raycast when sending a message] - 2024-07-03

- Added a preference allowing users to close Raycast when sending a message.
- Fixed an issue where "empty" contacts were appearing in the contact list dropdown.

## [New address field] - 2024-3-28

There is now an `Address` field in the `Send Message` command, allowing you to choose the address to which you want to send the message.

## [Added metadata image] - 2024-03-13

## [Initial Version] - 2023-12-22
