# AtomTick Changelog

## [GMT Hand] - {PR_MERGE_DATE}

- Added an optional 24-hour GMT hand and inner 24-hour scale to **Analog Clock**, configurable via preferences (`Show 24-hour GMT hand` and `GMT Hand Timezone`, defaulting to `UTC`).
- Added GMT hand time and timezone readout to the **Analog Clock** metadata panel, plus a **Configure Clock Preferences** action.

## [Initial Version] - 2026-07-29

- Analog Clock: live SVG watch face with a centered digital `HH:MM:SS` caption, NTP-corrected.
- Copy Atomic Time: copy the NTP-synchronized instant to the clipboard as ISO-8601.
- Automatic system timezone detection, with an optional manual timezone override preference.
- Toast notification when NTP sync fails (clock falls back to the system clock).
