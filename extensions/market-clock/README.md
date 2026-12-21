# Market Clock — Global Trading Sessions

Which stock markets are open right now, when the next one opens or closes, and every exchange's day laid out in **your** timezone — straight from Raycast.

No account or API key is required. Market Clock uses scheduled trading hours. It does not track prices or unscheduled trading halts.

![Market Timeline](media/market-timeline.png)

*The images in this guide illustrate the interface using example data. Exchange icons, labels and layouts may differ in the app.*

## Commands

### Search Market Hours

Search every exchange and filter by region or your favorites. Markets are grouped into **Open Now**, **Extended Hours** and **Closed**, each row with a status tag, a countdown and the exchange's local time.

![Market Clock](media/market-clock.png)

Press `↵` for the detail pane: today's sessions in your time, upcoming closures and the exchange's website.

| Shortcut | Action |
| --- | --- |
| `↵` | Show / hide details |
| `⌘ ↵` | Open the exchange's website |
| `⌘ D` | Exchange page with today's session bar |
| `⌘ T` | Market Timeline |
| `⌘ P` | Add to / remove from favorites |

![Exchange page](media/exchange-detail.png)

### Market Timeline

Your favorite markets on one 24-hour axis in your local time: overnight, pre-market, regular and after-hours sessions, a now-line, and the next close, next open and best overlap alongside. An exchange closed for a holiday shows a dashed row when no sessions overlap your day. Sessions from adjacent trading dates remain visible.

### Market Holidays

Closures and early closes for the next 90 days, for your favorite exchanges, all of them, or just one. Early-close dates and times use your timezone. Full holidays retain the exchange date. View the affected exchanges alongside your favorites on the day's timeline or add it to Google Calendar.

### Menu Bar (macOS)

Your favorite markets in the menu bar, refreshed every minute: `Open · 2h 14m`, `Closed · 09:15`. The title can show the open count, the first market's countdown, or just the icon.

### Market Session Alerts

Runs in the background every minute and shows a notification when one of your favorite markets opens, for example `NSE regular session opened`. Set **Alert On** to **All Sessions** to also hear about pre-market, after-hours and overnight sessions. Several openings in the same minute share one notification.

Alerts are on by default. Run **Market Session Alerts** once to start it, then turn alerts off any time with **Session Alerts** in the extension's settings.

## Widgets

Cards for Raycast's root search, all driven by your favorite markets. Counts and event rankings include every favorite. Lists and gauges display up to 12 items.

| Widget | Template | Shows |
| --- | --- | --- |
| Next Market Event | Timer | A live countdown to the next open or close |
| Market Sessions | Gauges (ring) | Session progress while open, the wait while closed, with time left |
| Session Dials | Gauges (dial) | Time until each market's close or open |
| Market Overview | Stats | Markets open now, the next close and the next open |
| Market Status | List (tiles) | Each market's phase: regular, pre-market, closed… |
| Upcoming Opens & Closes | List (rows) | Next events, soonest first |
| Markets Open | Status | "3 markets open · NYSE · NASDAQ · LSE" |

## Features

- Pre-market, regular, after-hours and overnight sessions, each in its own color.
- Midday breaks (Tokyo, Hong Kong, Shanghai, Singapore) and early closing days.
- Weekends and exchange holidays: countdowns skip them and count to the next real open.
- Your timezone is detected automatically, and daylight saving is handled for you and for every exchange.
- Favorite the markets you follow: the timeline, menu bar and widgets show only those.

Markets: NSE, BSE, NYSE, NASDAQ, TSX, LSE, Xetra, Euronext Paris, SIX, JSE, TSE, HKEX, SSE, KRX, SGX, ASX.

US overnight hours follow [NYSE Arca](https://www.nyse.com/trade/equities/extended-hours-trading) and [Nasdaq](https://www.nasdaq.com/23-5-trading). Starting December 6, 2026, the overnight session begins at 9 p.m. Eastern on the evening before a trading day.

## Moving through time

The Market Timeline can show any moment. Each status and countdown changes to match the moment shown. Day shortcuts preserve your local time across daylight-saving changes. If the target time falls in a skipped hour, the shortcut moves forward by the gap. Typed queries reject nonexistent times, invalid dates and unrecognized words.

| Shortcut | Action |
| --- | --- |
| `⌘ →` / `⌘ ←` | Later / earlier by 1 hour |
| `⌥ →` / `⌥ ←` | Later / earlier by 15 minutes |
| `⌘ ↓` / `⌘ ↑` | Next / previous day |
| `⌘ L` | Type a time: `3pm`, `mon 9:30`, `dec 24`, `tomorrow 8am ET`, `+2h` |
| `⌘ D` | Jump to a date and time |
| `⌘ N` | Back to now |

`⌘ L` (Go to Time…) understands:

- `3pm`, `15:30`, `noon`
- `mon 9:30`, `tomorrow 8am`, `dec 24`, `24 dec 13:00`, `2027-01-26`
- `+2h`, `-30m`, `in 90m`
- A timezone after the time: `9:30am et`, `4pm jst`, `8am uk`. Without one, times are in your own timezone.

On Windows, use `Ctrl` in place of `⌘` and `Alt` in place of `⌥`.

## Market data

Market definitions and holidays are bundled as JSON and checked every 12 hours against the [Market Clock data repository](https://github.com/akshykhade/market-clock/tree/main/data).

If a download fails or is out of date, Market Clock uses the most recent valid cached or bundled schedules. Use **Refresh Market Data** to check for updates.

**Partial holiday data** means that some closures may be missing. Check the exchange calendar before relying on these dates. The current schedules cover 2026–2028. Coverage is partial for NSE, BSE, SSE and KRX from 2027 and for HKEX and SGX in 2028.
