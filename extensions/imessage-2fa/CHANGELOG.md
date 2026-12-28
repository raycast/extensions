# Messages 2FA Changelog

## [Fast Apple Mail codes from every account] - {PR_MERGE_DATE}

- Apple Mail codes are read from Mail's own index and message files instead of through AppleScript: a check takes milliseconds instead of seconds per message in a large mailbox, and Mail no longer has to be scripted every second. The AppleScript path stays as a fallback when the index can't be read
- Apple Mail codes are found in the inbox of every account. Before, only the first account was read, and nothing was found when its inbox wasn't named `INBOX` (for example Exchange's `Inbox`). Gmail inbox mail that Mail stores under All Mail is found too
- Email is checked once a second instead of twice
- "Ignore already read messages" now also applies to Apple Mail
- Pressing Enter on a message that holds both a code and a sign-in link pastes the code instead of opening the link
- German codes after "lautet" or "ist" are found when a code word comes first, such as "Dein Code lautet: 4829"

## [Show the Full Disk Access screen] - 2026-11-21

- When Raycast has no Full Disk Access, the command now shows the permission screen with a button to open System Settings, instead of the error `unable to open database ".../chat.db"` ([#30793](https://github.com/raycast/extensions/issues/30793))

## [Fix iMessage codes on recent macOS versions] - 2026-11-07

- iMessage codes show up again when macOS stores the message body only in `attributedBody`. The body was cut off at the first NUL byte when read as text, so no codes were found ([#29673](https://github.com/raycast/extensions/issues/29673), [#21910](https://github.com/raycast/extensions/issues/21910))

## [Update contributors] - 2026-10-12

- Move `ronaldheft` to past contributors.

## [Fix codes read from CSS colours] - 2026-10-12

- HTML-only emails no longer report a CSS colour such as `#999999` as the code: style, script and head blocks are dropped before the code is extracted ([#30102](https://github.com/raycast/extensions/issues/30102))

## [Fix invalid verification links] - 2026-05-28

- Ignore unsupported verification link URLs before rendering them in the list.

## [Fix Time Sensitive iMessage codes] - 2026-05-27

- Fixed iMessage code detection when macOS stores notification labels separately from the message body.

## [Update] - 2025-12-17

- Add support for extracting text from binary data in iMessage messages

## [Update] - 2025-11-08

- Add support for Epos Card 2FA (Japanese Credit Card)

## [Update] - 2025-04-29

- Resolves issue with code extraction for iMessage

## [Update] - 2025-04-28

- Add the functionality for directly opening verification/ sign-in links that were received via Email (Apple Mail / Gmail)

## [Update] - 2025-02-17

- Add ability to type the 2FA code instead of pasting it

## [Update] - 2025-02-13

- Add support for Email 2FA codes alongside iMessage
- Add ability to switch between iMessage, Email, or both sources
- Add source filtering dropdown in the UI

## [Update] - 2024-09-25

- Add support for Portuguese auth/code references

## [Update] - 2024-05-28

- Add support for Chase 2FA code pattern

## [Update] - 2024-04-12

- Add unit test for regresion testing of code matching
- Fix issue where phone numbers are matched as codes

## [Update] - 2024-04-05

- Resolve issue where codes with dash were not correctly matched

## [Update] - 2024-03-18

- Allow alphanumeric codes

## [Update] - 2024-02-20

- Add temporal unit options for searching iMessage for 2FA codes

## [Update] - 2023-12-13

- Resolves an issue where only "read" messages are shown when `ignoreRead` option is disabled

## [Update] - 2023-11-14

- Add option to ignore messages that have been read

## [Update] - 2023-09-23

- Resolves an issue where text codes would not be detected if their pattern resembled a phone number shortcode

## [Update] - 2023-09-11

- Resolves an issue where whitespace (both missing or additional) could prevent code detection

## [Update] - 2023-08-31

- Resolves an issue where "2FA" is identified as the code

## [Update] - 2023-08-18

- Adds support for uppercase alphanumberic 2FA codes between 3 and 8 characters

## [Update] - 2023-08-11

- Resolves an issue where phone numbers get extracted instead of the actual two-factor code.

## [Update] - 2023-04-13

- Resolves [iMessage 2FA] support code format 123-456 #5523 by making the check case-insensitive
- Modified the logic to no longer use if/else. This is because sometimes we identify a match and only capture part of the code.

## [Update] - 2023-01-16

- Add polling of 2FA codes

## [Update] - 2022-10-24

- Add paste code as default action for 2FA.
- Add support for Douyin 2FA.

## [Initial Version] - 2022-10-14
