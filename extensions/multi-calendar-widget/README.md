# Multi-Calendar Widget

View Persian (Jalali), Islamic (Hijri), and Gregorian dates and holidays in Raycast on macOS and Windows.

## Widgets

Open **Manage Widgets** and add **Multi-Calendar Widget**. Pick one of six layouts in widget preferences:

- **Status** *(default)* — numeric date with a fitted occasion/date line below.
- **Big Hero Day** — large day numbers with full date underneath.
- **Stats Ring** — active calendars with year-progress rings.
- **4-Day Tiles** — minute-updating analog clock for today and bold day badges for the next three days.
- **Multi-Calendar** — compact rows for 1–3 calendars (with optional minimal date-only mode).
- **7-Day Week** — current week with green (today) and red (holiday/weekend) dots.

You can customize the click action (open calendar, open today, or copy), card width (`Compact` / `Medium` / `Wide`), independent calendar overrides, calendar labels (`en` / `fa` / `ar`), and numeral style. Full dates and occasions appear in hover tooltips.

## Commands

- **Show Today's Date** — list or card view with quick copy formats (`/`, `-`, `.`, `DD/MM/YYYY`, `MM/DD/YYYY`, full text).
- **View Calendar** — monthly card, 3-month, 7-column grid, split-pane, and day list views with a `Cmd+M` / `Ctrl+M` occasions panel and theme/font options.

## Screenshots

| Monthly Card | Stats Ring Widget |
| :---: | :---: |
| ![Monthly Card](media/multi-calendar-widget-1.jpg) | ![Stats Ring Widget](media/multi-calendar-widget-2.jpg) |
| **4-Day Tiles Widget** | **7-Day Week Widget** |
| ![4-Day Tiles Widget](media/multi-calendar-widget-3.jpg) | ![7-Day Week Widget](media/multi-calendar-widget-4.jpg) |
| **7-Column Grid** | **Show Today's Date (Dark)** |
| ![7-Column Grid](media/multi-calendar-widget-5.jpg) | ![Show Today's Date](media/multi-calendar-widget-6.jpg) |

## Holidays & Privacy

Calendar conversions and bundled Iranian public holidays (`1403–1406`) work offline. Some other calendars include built-in recurring rules. Countries marked **Offline** include built-in data and also support OpenWorkdays (and Nager where available); online-only countries require a download for public holiday data. Dates outside published annual lists may be estimates, particularly for lunar observances.

In extension preferences, select **Holiday Calendar Country** and **Holiday Data Source**, then enable **Online Holiday Sync** for automatic downloads:

- **Automatic (Recommended)** — uses Nager.Holidays where available and OpenWorkdays for all other countries.
- **Offline Built-in Data Only** — disables network sync and hides the manual sync action.
- **OpenWorkdays (All 50 Countries)** — covers all 50 countries (`2024–2030`; UK covers England and Wales; estimated dates are labeled **Estimated**).
- **Nager.Holidays (OpenWorkdays Fallback)** — uses Nager where covered and falls back to OpenWorkdays where Nager has no data.

For synced Gregorian years, online public holidays replace built-in public holiday entries while preserving non-holiday cultural observances (such as Yalda). **Sync Holidays Online** in View Calendar shows the active source and downloads on demand unless **Offline Built-in Data Only** or **None** is selected. Automatic downloads are off by default, send only the selected country and year, require no API key, and store separate local caches per source. Data is adapted from [OpenWorkdays](https://openworkdays.com/api/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Nager.Holidays terms of service](https://nagerholidays.com/legal/termsofservice)
