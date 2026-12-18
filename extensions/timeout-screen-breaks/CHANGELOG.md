# Timeout - Screen Breaks Changelog

## [Fix Breaks After Sleep] - {PR_MERGE_DATE}

- Sleep is now read from macOS itself, so a sleep long enough to count as a break resets your timeouts as soon as you wake, in the menu bar and widgets too
- A break that was about to start when the Mac went to sleep no longer pops up after waking
- A late background run is no longer mistaken for sleep, which could skip a break
- The menu bar and widgets start an overdue break instead of showing 0:00

## [Initial Version] - 2026-12-17

- Multiple configurable timeouts with interval, break length, message, snooze, skip and active hours
- Fullscreen break screen with countdown on all displays
- Background scheduler, menu bar command and pause / resume command
- Next Break and Timeouts widgets for root search
