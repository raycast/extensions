# PeakTock Today

A Raycast widget that shows today's typing stats from [PeakTock](https://peaktock.com), a Mac app that measures your typing while you work: words per minute, words typed and accuracy, each compared with your recent average.

## Requirements

- PeakTock 0.4.2 or later, the direct download from [peaktock.com](https://peaktock.com), running on the same Mac. The Mac App Store version of PeakTock does not include this widget connection.
- Raycast 2.16 or later.

## Setup

1. Open PeakTock.
2. In Raycast, run **Manage Widgets** and add **PeakTock Today**.
3. Select the card and press Enter (**Connect PeakTock**).

## What the card shows

| Row         | Example  | Trend                                                   |
| ----------- | -------- | ------------------------------------------------------- |
| WPM         | `84 WPM` | Change against your 7-day average, such as `↗ 6% vs 7d` |
| Words typed | `1,248`  | Your daily average, such as `Daily avg 1,020`           |
| Accuracy    | `96.4%`  | Change against your 7-day average, such as `↘ 0.4 pts`  |

Actions: **Open PeakTock**, **Reload Stats** and **Disconnect PeakTock**. The card refreshes every 30 seconds while Raycast is open, and every 5 minutes in the background.

## Privacy

- PeakTock shares nothing until you press Enter on the card. Sharing is off every time PeakTock starts, and it ends when you choose **Disconnect PeakTock** or quit PeakTock.
- The card asks PeakTock over a private connection on your Mac that only your user account can use. Nothing leaves your Mac, and the extension makes no network requests. PeakTock writes no stats to disk for the widget.
- PeakTock sends only a format version, today's date, your time zone, the time of the answer, WPM, words typed, accuracy and their recent averages. It never sends keystrokes, words or app names.
- Raycast keeps its own copy of the last card it showed.
- Another program running under your user account could also connect to PeakTock and read the same numbers.

## Known limits

- If pressing Enter does not connect the card, press it again or use ⌘K → **Connect PeakTock**.
