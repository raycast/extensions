# Spark Changelog

## [1.4.6] - {PR_MERGE_DATE}

- Find Verification Code finds codes in the email body when the subject has none, and lets you pick when the body holds more than one number
- Pick Verification Code shows the text around a code found in the body, so you can tell it from a ZIP code or an order number
- Only emails whose subject mentions a code, verification, a one-time password, 2FA, or authentication count, so order numbers and sign-in alerts are no longer taken for codes
- Codes are 5 to 8 digits long

## [1.4.5] - 2026-12-10

- New Find Verification Code command: pastes or copies the code from an email that arrived in the last 10 minutes without opening a window, and opens Pick Verification Code only when there are several
- Choose whether the code is pasted into the frontmost app or copied to the clipboard in the extension's preferences

## [1.4.4] - 2026-11-23

- Open in Spark opens the selected email, draft, or meeting on Windows, not just Spark's window

## [1.4.3] - 2026-11-21

- Raycast AI sends, schedules, and unschedules drafts, sets their follow-up reminders, and deletes several drafts at once
- Raycast AI sees scheduled and unsent mail in the Outbox
- Raycast AI reads your Spark Profile and Custom Instructions before writing a draft, and can mention teammates in team comments
- Needs Spark Desktop 3.33 or later

## [1.4.1] - 2026-11-17

- Inbox by Smart Category, Search Mail, Folders, Agenda, Find Free Time, Contacts, Compose, and Meeting Notes
- Ask Raycast AI about your mail, calendar, and meetings with `@spark`, including ready-made Spark skills
- Raycast AI can show attached images inside a draft's text and list events from calendars that are hidden in Spark
- Works on Mac and Windows
- Needs Spark Desktop with Spark CLI 1.4.1 or later
