# RemCTL for Raycast Changelog

## [New Icon and Fixes for Large Libraries] - {PR_MERGE_DATE}

- A new pixel icon that matches RemCTL's other apps.
- The completed view and Raycast AI now show the reminders you completed most recently. They used to show the oldest ones in a large library. This needs RemCTL 2.11.2 or later; with an older version, everything else works as before.
- Libraries with more than 10,000 active reminders load in full. The rest used to be left out without a warning.
- The extension finds RemCTL in `~/.local/bin`, where RemCTL 2.12.0 installs it, as well as in `~/bin`.

## [Initial Version] - 2026-12-03

- Today, Upcoming, Flagged, Search, and My Lists, with real Reminders list badges, sections, subtasks, and smart lists.
- Add Reminder, Quick Add from root search, Import, Remind Me About This Tab, and Add Selected Text as Reminder.
- A menu bar item with today's reminders.
- Recently Deleted, Reminder Templates, and RemCTL Status.
- Raycast AI: 27 tools that ask before every change, `@` mentions for reminders and lists, and a Daily Review skill.
- A setup screen with install steps when RemCTL is missing or not ready.
