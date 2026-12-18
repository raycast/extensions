# Market Clock — Global Trading Sessions

Which stock markets are open right now, when the next one opens or closes, and every exchange's day laid out in **your** timezone — straight from Raycast.

No account or API key is required. Market Clock uses scheduled trading hours. It does not track prices or unscheduled trading halts.

![Market Timeline](media/market-timeline.png)

*The images in this guide illustrate the interface using example data. Exchange icons, labels and layouts may differ in the app.*

## Commands

### Market Clock

Search every exchange and filter by region or your pinned list. Markets are grouped into **Open Now**, **Extended Hours** and **Closed**, each row with a status tag, a countdown and the exchange's local time.

![Market Clock](media/market-clock.png)

Press `↵` for the detail pane: today's sessions in your time, upcoming closures and the exchange's website.

| Shortcut | Action |
| --- | --- |
| `↵` | Show / hide details |
| `⌘ ↵` | Open the exchange's website |
| `⌘ D` | Exchange page with today's session bar |
| `⌘ T` | Market Timeline |
| `⌘ P` | Pin / unpin the exchange |

![Exchange page](media/exchange-detail.png)

### Market Timeline

Your pinned markets on one 24-hour axis in your local time: overnight, pre-market, regular and after-hours sessions, a now-line, and the next close, next open and best overlap alongside. An exchange closed for a holiday shows a dashed row when no sessions overlap your day. Sessions from adjacent trading dates remain visible.

### Market Holidays

Closures and early closes for the next 90 days, for your pinned exchanges, all of them, or just one. Early-close dates and times use your timezone. Full holidays retain the exchange date. Open the day's timeline or add it to Google Calendar.

### Menu Bar

Your pinned markets in the menu bar, refreshed every minute: `Open · 2h 14m`, `Closed · 09:15`. The title can show the open count, the first market's countdown, or just the icon.

## Widgets

Cards for Raycast's root search, all driven by your pinned markets. Counts and event rankings include every pin. Lists and gauges display up to 12 items.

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
- Pin the markets you follow: the timeline, menu bar and widgets show only those.

Markets: NSE, BSE, NYSE, NASDAQ, TSX, LSE, Xetra, Euronext Paris, SIX, JSE, TSE, HKEX, SSE, KRX, SGX, ASX.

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

Market definitions and holidays are bundled as JSON and refreshed from the [Market Clock data repository](https://github.com/akshykhade/market-clock/tree/main/data).

- [`data/markets.json`](data/markets.json): sessions, timezones and weekends. Written by hand.
- [`data/holidays.json`](data/holidays.json): holidays and early closes for each calendar. Generated, do not edit by hand.

The extension downloads both files from the data repository’s `main` branch and caches them. A copy is bundled with the extension, so it works offline and before the first download. A fix merged to `main` reaches users without a new extension release. The default feed must have a `version` at least as high as the bundled file. Custom URLs use their own version sequence.

To point the extension at a fork, set **Market Data URL** in the extension preferences to the folder that holds the two files, for example `https://raw.githubusercontent.com/<you>/market-clock/main/data`.

### Updating holidays

Holidays are written as rules in [`scripts/holiday-rules.ts`](scripts/holiday-rules.ts) (Easter, "third Monday of January", substitution when a holiday falls on a weekend, and so on). Regenerate the JSON after changing them:

```sh
npm run generate-data
```

The bundled calendars cover 2026–2028. Both exchange detail views and Market Holidays warn when coverage is partial. A missing closure in a partial year can make the exchange appear open. Check the exchange calendar before relying on those dates.

| Exchanges | Coverage and sources |
| --- | --- |
| NSE, BSE | 2026 is in `INDIA_PUBLISHED`. Add the exchange lists for 2027 and 2028 when available. |
| HKEX | Exchange notices for [2026](https://www.hkex.com.hk/-/media/HKEX-Market/Services/Circulars-and-Notices/Participant-and-Members-Circulars/SEHK/2025/ce_SEHK_CT_075_2025.pdf) and [2027](https://www.hkex.com.hk/-/media/HKEX-Market/Services/Circulars-and-Notices/Participant-and-Members-Circulars/SEHK/2026/cc_SEHK_CT_077_2026.pdf) include half days. 2028 is partial. |
| SSE | [2026 exchange schedule](https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20251222_10802510.shtml). The [2027 public holidays](https://big5.www.gov.cn/gate/big5/www.gov.cn/zhengce/content/202611/content_7085101.htm) are provisional for trading. 2027 and 2028 are marked partial. |
| KRX | [2026 extended breaks](https://kind.krx.co.kr/external/dst/notice/11637/%5B%ED%95%9C%EA%B5%AD%EA%B1%B0%EB%9E%98%EC%86%8C%5D%202026%EB%85%84%20%EC%98%AC%EB%B9%BC%EB%AF%B8%EA%B3%B5%EC%8B%9C%20%EC%95%88%EB%82%B4.pdf) and [additional closures](https://docs.publicnow.com/viewDoc?filename=37151%5CEXT%5CC324C1207E64FD91B987648534FF8545ABCD902C_BF3AB79ADDE83CEC7F9E6943AC7D9D2E9DBFEFDE.PDF). [2027 public holidays](https://m.korea.kr/briefing/pressReleaseView.do?newsId=156768474) provide provisional dates. 2027 and 2028 are marked partial. |
| SGX | [SGX trading hours and half days](https://www.sgx.com/securities/trading) and [Singapore public holidays](https://www.mom.gov.sg/employment-practices/public-holidays) cover 2026 and 2027. 2028 is partial. |

## Development

```sh
npm install
npm run dev     # run in Raycast
npm test        # compile and run the Node regression suite without Raycast
npm run lint
npm run build
```
