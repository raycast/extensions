# Prayer Times Widgets

Offline Islamic prayer times, live countdown, progress rings, Hijri calendar widgets, and Qibla direction right in Raycast Root Search — for macOS and Windows.

All calculations run locally on your device using the astronomical `adhan` engine with **no network requests, no account, and no tracking**.

## Widgets

Add any combination of widgets via **Manage Widgets** in Raycast:

- **Next Prayer**: Live countdown timer and progress bar to the next obligatory prayer, rolling over automatically when the timer reaches zero (and counting down to tomorrow's Fajr after Isha).
- **Today**: Full 6-row daily schedule (`Fajr`, `Sunrise`, `Dhuhr` / `Jumu'ah`, `Asr`, `Maghrib`, `Isha`) with checkmarks for passed prayers, live relative time on the next prayer, and a widget setting to choose **Next Prayer First** (ideal for narrow cards) or **Chronological**.
- **Prayer Progress**: Two ring gauges showing elapsed time since the previous prayer and time remaining until the next prayer (adapting timeline order automatically for English LTR and Arabic RTL).
- **Hijri Date**: Current Umm al-Qura Hijri date (`AH` / `هـ`) with Gregorian subtitle, local moon-sighting adjustment (`-2` to `+2` days), and automatic Maghrib or midnight rollover.
- **Hijri Moon**: Lunar month progress ring with a live 8-phase moon icon alongside an exact Umm al-Qura countdown to **Ramadan** (automatically switching to **Eid al-Fitr** during Ramadan). Includes a widget setting to choose **Moon & Ramadan Rings** (compact icons) or **Scrollable Pages** (full date at 1/3 width).

## Commands

- **Today's Prayer Times**: Full timetable for today, Sunnah times (Middle of the Night & Last Third of the Night), and tomorrow, with quick copy actions.
- **Qibla Direction**: Visual compass, Qibla bearing in degrees and cardinal direction, great-circle distance to the Kaaba, and direct Maps link.

## Setup & Preferences

1. Open **Extension Preferences** (or press `↵` on any widget's setup card).
2. Choose your **City** from 50+ built-in presets, or select **Custom Coordinates** to enter any latitude, longitude, and custom location label.
3. Customize as needed:
   - **Calculation Method**: 12 supported methods, defaulting to **Umm al-Qura** (with automatic 120-minute Ramadan Isha rule).
   - **Asr Juristic School**: Standard (Shafi'i, Maliki, Hanbali) or Hanafi.
   - **Language & Numerals**: English and Arabic (with full RTL text isolation and Latin or Arabic-Indic numerals).
   - **Time Format & Offsets**: 12-hour or 24-hour clock, Friday **Jumu'ah** label toggle, Hijri day adjustment (`-2` to `+2`), Hijri rollover at Maghrib or midnight, and per-prayer minute offsets (`-30` to `+30`).

## Privacy

Your location and preferences never leave your device. No external APIs or analytics are used.
