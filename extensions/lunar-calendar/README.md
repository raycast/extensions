[Read in Chinese / 中文文档](README-CN.md)
# Chinese Lunar Calendar

An elegant, native Raycast extension to check the Chinese Lunar Calendar and public holidays. Easily view lunar dates, 24 solar terms, public holiday arrangements, and traditional festivals directly within Raycast.

![Image](metadata/img1.png)

## 💡 Key Features

- 📅 **Full Calendar View**: Out-of-the-box SVG rendered grid calendar that perfectly matches the Raycast native UI.
- 🏮 **Lunar Dates & Solar Terms**: Automatically calculates lunar dates (1st to 30th), Heavenly Stems and Earthly Branches, and displays 24 solar terms (e.g., Autumn Equinox, White Dew).
- 🚩 **Public Holidays & Workdays**: Synchronizes the latest official public holiday schedules, clearly marking **"休"** (Off-days with red badges) and **"班"** (Adjusted workdays).
- 🎉 **Traditional & Solar Festivals**: Shows every festival provided by the lunar calendar library — traditional ones (Spring Festival, Mid-Autumn, Longtaitou) as well as solar ones (Valentine's Day, Mother's Day, Christmas), with no hardcoded whitelist. Observance / international days (e.g. 全民国防教育日, 世界住房日) are not shown.
- 🗓️ **Today's Lunar Widget**: A Root Search widget showing today's solar/lunar date, weekday, workday or holiday status, and today's festival or solar term.

## ⌨️ Shortcuts

In the extension detail view, you can use the following shortcuts for navigation:

| Shortcut | Action |
| :--- | :--- |
| `Mod` + `→` | Switch to **Next Month** |
| `Mod` + `←` | Switch to **Previous Month** |
| `Mod` + `T` | Quickly return to **Today** |

## 🗓️ Today's Lunar Widget

Run **Manage Widgets** in Raycast and add the widget to pin a card at the top of Root Search:

- Solar date, weekday, and **workday / holiday / adjusted workday** status (same data source as the calendar's 休 / 班 badges)
- Lunar day, lunar month and Gan-Zhi year, e.g. `冬月`, `农历 · 丙午年`
- Today's festivals or solar terms (all of them, joined), or "无" when there is none — hover the accessory to read the full list

Resize the card with `⌘ +` / `⌘ −` (`Ctrl` on Windows). Clicking or pressing Enter opens the full monthly calendar, and the action panel can copy today's details. The widget refreshes every four hours in the background and detects midnight rollover while visible.
