[Read in Chinese / 中文文档](README-CN.md)
# Chinese Lunar Calendar

An elegant, native Raycast extension to check the Chinese Lunar Calendar and public holidays. Easily view lunar dates, 24 solar terms, public holiday arrangements, and traditional festivals directly within Raycast.

![Image](metadata/img1.png)

## 💡 Key Features

- 📅 **Full Calendar View**: Out-of-the-box SVG rendered grid calendar that perfectly matches the Raycast native UI.
- 🏮 **Lunar Dates & Solar Terms**: Automatically calculates lunar dates (1st to 30th), Heavenly Stems and Earthly Branches, and displays 24 solar terms (e.g., Autumn Equinox, White Dew).
- 🚩 **Public Holidays & Workdays**: Synchronizes the latest official public holiday schedules, clearly marking **"休"** (Off-days with red badges) and **"班"** (Adjusted workdays).
- 🎉 **Traditional & Solar Festivals**: Shows every festival provided by the lunar calendar library — traditional ones (Spring Festival, Mid-Autumn, Longtaitou) as well as solar ones (Valentine's Day, Mother's Day, Christmas), with no hardcoded whitelist. Observance / international days (e.g. 全民国防教育日, 世界住房日) are not shown.
- 🗓️ **Today's Lunar Widget**: A Root Search widget with today's lunar date as the focal value, and a second line for the solar date, weekday, festival / solar term, or workday / holiday status.

## ⌨️ Shortcuts

In the extension detail view, you can use the following shortcuts for navigation:

| Shortcut | Action |
| :--- | :--- |
| `Mod` + `→` | Switch to **Next Month** |
| `Mod` + `←` | Switch to **Previous Month** |
| `Mod` + `T` | Quickly return to **Today** |

## 🗓️ Today's Lunar Widget

Run **Manage Widgets** in Raycast and add the widget to pin a card at the top of Root Search:

- The **lunar date is the focal value**, e.g. `冬月初九`
- One line below it switches by state: the solar date and weekday on normal days, today's festival / solar term (all names joined) when there is one, or a **休假 / 调休上班** marker on official holidays and adjusted workdays (same data source as the calendar's 休 / 班 badges)

The action panel opens the full monthly calendar and can copy today's details, the solar date, the lunar date (including the Gan-Zhi year), or the festival / solar term. Resize the card with `⌘ +` / `⌘ −` (`Ctrl` on Windows); clicking or pressing Enter opens the monthly calendar. The widget detects midnight rollover while visible.
