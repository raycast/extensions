# Timeout - Screen Breaks Changelog

## [Customize the Break Screen] - {PR_MERGE_DATE}

- New command _Customize Break Screen_: themes, colors, gradient, font, text size, progress bar or ring, and which elements are shown, with a live preview
- The break screen opacity moved from the preferences into this command and starts at 92% again

## [Fix Breaks After Sleep] - 2026-12-18

- Sleep is now read from macOS itself, so a sleep long enough to count as a break resets your timeouts as soon as you wake, in the menu bar and widgets too
- A break that was about to start when the Mac went to sleep no longer pops up after waking
- A late background run is no longer mistaken for sleep, which could skip a break
- The menu bar and widgets start an overdue break instead of showing 0:00

## [Initial Version] - 2026-12-17

- Multiple configurable timeouts with interval, break length, message, snooze, skip and active hours
- Fullscreen break screen with countdown on all displays
- Background scheduler, menu bar command and pause / resume command
- Next Break and Timeouts widgets for root search
