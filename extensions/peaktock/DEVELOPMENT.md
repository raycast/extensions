# PeakTock Today: developer guide

A Raycast Root Search card that shows today's WPM, words typed and accuracy from PeakTock, with trend labels against the recent average. Design **B2 · Trend rows**.

- Plan: [`docs/specs/2026-12-10-raycast-widget-plan.md`](../docs/specs/2026-12-10-raycast-widget-plan.md)
- Design mockup: [`docs/specs/2026-12-10-raycast-widget-variations-mockup.html`](../docs/specs/2026-12-10-raycast-widget-variations-mockup.html), section B2

While PeakTock runs, the card asks it for today's stats over a private local connection. PeakTock writes no stats to disk for this card. Developer ID build of PeakTock only; the Mac App Store build has no connection.

## Privacy

- **Default: not shared.** The running PeakTock owns the sharing decision, in memory only. Sharing is off every time PeakTock starts. It turns on only when you press Enter on the card (**Connect PeakTock**), and it ends at **Disconnect PeakTock** or when PeakTock quits. While it is off, PeakTock answers the card with "not connected" and reads no stats. Previews in Manage Widgets have no actions, so a preview can never connect. While sharing is on, previews and every placed card show stats, and Raycast refreshes the card every 5 minutes while it is hidden.
- **Nothing saved by the extension.** The extension keeps no sharing decision and no stats on disk. Earlier drafts of this PR saved a consent record in `peaktock-consent/consent.sqlite` in the extension's Raycast support folder; this version never reads or writes it. See the cleanup below.
- **What is on disk.** PeakTock writes no stats to disk for the widget. In `~/Library/Application Support/PeakTock Raycast/` (mode 0700) it creates the socket `peaktock.sock` (mode 0600), which holds no data. PeakTock removes the socket on quit. A crash leaves the empty socket node, which the next launch replaces.
- **Who can ask.** While PeakTock runs, it answers only programs running under your user account: it checks the connecting process's user ID before it reads the request and closes any other. Folder and socket permissions keep other accounts out; if inherited access settings (ACLs) on a parent folder let another account reach the socket, PeakTock still refuses it before any reply. Any other program running as you could also send Connect and ask PeakTock for the same numbers. This risk is accepted by the owner and disclosed in PeakTock's About text. [Waiver](https://github.com/Laserducktales/PeakThock/pull/390#issuecomment-7601406201)
- **What it gets.** One reply line per request with exactly the fields below. PeakTock computes it from one database snapshot and keeps nothing after it sends the reply. It never contains keystrokes, words, app names or layout identifiers.
- **Disconnect and Raycast's saved card.** **Disconnect PeakTock** stops the card's pending requests at once and shows an empty card. PeakTock turns sharing off before it confirms, and answers any reply still being computed with "not connected". Once PeakTock confirms, it sends no stats until a new Connect, and a late reply never returns to the card. If PeakTock cannot confirm (no answer, an error, or PeakTock not running), that card stays stopped, asks nothing and offers a retry. Raycast saves its own copy of the last rendered card, with its values, to disk, and its retention is undocumented; it can show an older saved card while a new run loads. Limit: the stopped state after a failed Disconnect lives in that card's memory, so a new run of the card asks PeakTock again. Removing the card without Disconnect leaves sharing on until PeakTock quits.
- **Network.** This integration makes no network requests. The extension never opens the PeakTock database.

### One-time cleanup for earlier drafts

If you ran an earlier draft of this PR (the SQLite consent record), stop `npm run dev` first. Then this deletes only folders named `peaktock-consent` inside Raycast's own support folder, and prints each one it deletes:

```sh
find ~/Library/Application\ Support/com.raycast.macos -type d -name peaktock-consent -prune -print -exec rm -r {} +
```

For the file-based pilot (draft PR #390): it wrote files this version never reads or removes. If you ran that build, quit the old PeakTock build and stop its extension, then delete them once. This works in the default zsh even when some of the files are missing, and leaves every other file alone:

```sh
find ~/Library/Application\ Support/PeakTock\ Raycast -maxdepth 1 -type f \( -name today.json -o -name '.today.json.*.tmp' -o -name widget-active -o -name widget-disconnected \) -delete
```

## Known limits (accepted for the pilot)

- **Two PeakTock builds starting at the same moment.** If Debug and Release start within microseconds of each other, or one already has 16 connections waiting, the second can take over the socket. The card then talks to the second one, whose sharing starts off: press Enter to connect again. No stats leak. Accepted by Daniel on 12 December 2026.
- **First Enter may not connect.** Once in a live check, the first Enter closed Raycast and Connect did not reach PeakTock. Press Enter again or use ⌘K → **Connect PeakTock**. The cause is not confirmed.

## Requirements

- macOS with Raycast 2.16 or later (widgets shipped in 2.16).
- Node.js 22.22.2 or later (`@raycast/api` 2.16.0 requires it). Check with `node -v`.
- PeakTock (Developer ID build) with this change, running. Or `npm run fake-peaktock` for the checks below.

## Commands

Run these in `raycast-extension/`:

| Command                           | What it does                                                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm install`                     | Install dependencies.                                                                                                                                                     |
| `npm run dev`                     | Start the development server. Raycast loads the extension while this runs.                                                                                                |
| `npm test`                        | Run the parser, socket client, connection and card tests.                                                                                                                 |
| `npm run build`                   | Build to `dist/` (does not install into Raycast).                                                                                                                         |
| `npm run lint`                    | Raycast's manifest checks, ESLint and Prettier. Needs network access and a real Raycast username in `author`.                                                             |
| `npm run fake-peaktock -- <name>` | Quit PeakTock first. Serves a fixture over PeakTock's socket until Ctrl-C, with sharing off at start like PeakTock. Valid fixtures get today's date and the current time. |

Fake server names: the fixtures `normal`, `no-baselines`, `missing-metric`, `zero-accuracy`, `no-data`, `earlier-day`, `unknown-schema`, `malformed-fields`, `malformed`; also `silent` (never answers) and `error-<code>` (for example `error-unsupportedVersion`). Options after the name: `--slow` waits 1.5 s before each stats reply, and `--fail-disconnect` never confirms Disconnect.

## Protocol, version 2

The card connects to the socket, sends one line and reads one line. Then PeakTock closes the connection. Each request is exactly one of these lines, with a trailing newline:

| Request                     | Reply                                                                      |
| --------------------------- | -------------------------------------------------------------------------- |
| `{"v":2,"op":"connect"}`    | `{"sharing":"on","v":2}` after PeakTock turned sharing on                  |
| `{"v":2,"op":"disconnect"}` | `{"sharing":"off","v":2}` after PeakTock turned sharing off (see below)    |
| `{"v":2,"op":"today"}`      | The stats below while sharing is on, else `{"error":"notConnected","v":2}` |

Version 2 is the first with app-owned sharing. An earlier draft PeakTock spoke version 1 and answered `today` without any Connect; it answers version 2 lines with `{"error":"unsupportedVersion","v":1}`, so the card shows "Update needed", never its stats. The card treats Connect or Disconnect as confirmed only on exactly that reply. Before PeakTock replies to Disconnect, it answers every `today` still being computed with `notConnected`.

Stats reply, schema version 1:

```json
{
  "schemaVersion": 1,
  "date": "2026-12-10",
  "timeZone": "Europe/Berlin",
  "generatedAt": 1796909525000,
  "wpm": 84,
  "wordsTyped": 1248,
  "accuracy": 96.4,
  "wpmAvg7d": 79.2,
  "wordsDailyAvg": 1020,
  "accuracyAvg7d": 96.8
}
```

(sent on one line)

- `date` is a real local calendar date of the stats (`2026-02-31` is rejected). `timeZone` is an IANA name such as `Europe/Berlin`; a UTC offset such as `+02:00` is rejected. `generatedAt` is Unix epoch milliseconds and must be a valid JavaScript date.
- `wpm`, `wordsTyped` and `accuracy` are the menu bar's values for the active layout. `accuracy` and `accuracyAvg7d` are percentages from 0 to 100.
- Baselines: the previous 7 local days (today excluded), counting only days with typing data for the active layout. `wpmAvg7d` is character-weighted over every burst in that window, `accuracyAvg7d` is word-weighted, and `wordsDailyAvg` is the mean over the days with data. Each is `null` with fewer than 3 such days.
- Any metric or baseline can be `null`. A `null` metric shows `--`. A `null` baseline hides its trend.
- Error reply: `{"error":"<code>","v":2}` with `badRequest`, `unsupportedVersion`, `unknownOp`, `unavailable` or `notConnected`. The card never reads an error line as stats.
- PeakTock limits: 512-byte request line, 1 s to send it, 1.5 s to compute the reply. A request without a newline in time is closed unanswered. The card gives up after 2 s and rejects a reply line of 16 KiB or more. `generatedAt`, `wpm` and `wordsTyped` must be integers. Only `{"error":"unsupportedVersion"}` with `"v":1` or `"v":2` shows "Update needed".
- If Debug and Release PeakTock run at the same time, the first one to start serves. The second sees that the socket answers, logs it and does not serve until it is relaunched after the first quits.

## What the card shows

| Row | Icon                      | Title    | Subtitle   | Accessory                                       |
| --- | ------------------------- | -------- | ---------- | ----------------------------------------------- |
| 1   | PeakTock app icon         | `84 WPM` | `PeakTock` | `↗ 6% vs 7d`: percent change against `wpmAvg7d` |
| 2   | Keyboard, secondary color | `1,248`  | `words`    | `Daily avg 1,020`                               |
| 3   | Checkmark, teal `#38B2AC` | `96.4%`  | `accuracy` | `↘ 0.4 pts`: points against `accuracyAvg7d`     |

Up trends are teal `#38B2AC` with ↗. Down trends are orange `#ED8936` with ↘. Direction and color follow the sign of the unrounded change, as in the app, so a small fall can read `↘ 0% vs 7d`. Only an exact match or a rise is up. Hover an icon to see the stats date and the exact update time.

Card actions while sharing: **Open PeakTock** (only when Raycast finds `com.peaktock.app` or `com.peaktock.app.debug`), **Reload Stats** and **Disconnect PeakTock**. While PeakTock is not running: **Open PeakTock** and **Reload Stats** (a PeakTock that is not running shares nothing). "Update needed" keeps **Disconnect PeakTock**: a PeakTock that sends a newer stats format may be sharing. An older PeakTock that cannot be asked to stop leaves the card on "Disconnect didn't finish". When PeakTock says sharing is off: **Connect PeakTock** (Enter) and **Open PeakTock**.

| State                                                   | Card                                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------------------- |
| PeakTock says sharing is off (every launch starts here) | "PeakTock Today" · "Press Enter to connect PeakTock"                       |
| PeakTock not running (no socket, or nothing answers)    | "PeakTock isn't running", with **Open PeakTock** on Enter                  |
| Connect runs                                            | "Connecting PeakTock…"                                                     |
| PeakTock did not confirm Connect                        | "Connect didn't finish" · "Press Enter to try again"                       |
| Sharing, timeout, error reply or malformed reply        | "Today's stats aren't available"                                           |
| Sharing, PeakTock speaks another protocol version       | "Update needed"                                                            |
| Sharing, no typing yet today                            | "No typing yet today"                                                      |
| Disconnect runs                                         | "Disconnecting PeakTock…". Pending requests are stopped; nothing is asked. |
| PeakTock did not confirm Disconnect                     | "Disconnect didn't finish" · "Press Enter to try again". Nothing is asked. |

Refresh: the card asks PeakTock when it starts, then every 30 seconds while visible. While Raycast is hidden, Raycast runs it every 5 minutes (manifest `interval`). These are pilot settings.

## Pilot checks for Daniel

Record the result of each step, with a screenshot where useful. Steps 1 to 6 use the fake server, so quit PeakTock first. Steps 7 to 10 use PeakTock itself.

### 1. Start the extension

1. Quit PeakTock.
2. `cd raycast-extension`, then `npm install`.
3. `npm run dev` in one terminal. Keep it running. Watch its output for warnings.
4. `npm run fake-peaktock -- normal` in a second terminal.

### 2. Add and connect the card

1. Open Raycast and run **Manage Widgets**. Find **PeakTock Today**. Record what the preview shows: it must be "Press Enter to connect PeakTock", with no stats.
2. Press Enter to add it. Close Manage Widgets and open Raycast with an empty search field.
3. The card shows "PeakTock Today" · "Press Enter to connect PeakTock". Select it and press Enter.

Expected: three rows `84 WPM` / `1,248` / `96.4%`, with `↗ 6% vs 7d` in teal, `Daily avg 1,020`, and `↘ 0.4 pts` in orange.

### 3. Widths, themes and Compact Mode

- At **quarter**, **half** and **two-thirds** width (⌘ + and ⌘ −), record whether all three rows, the app icon and both trend accessories show on the first page, and which text Raycast truncates first at quarter width.
- In a light and a dark Raycast theme, record whether the teal `↗` and orange `↘` labels are easy to read.
- In Compact Mode, record whether the card shows, whether ⌘ ⇧ ↑ / ⌘ ⇧ ↓ page through it, and whether Enter and ⌘ K work.

### 4. States

Stop the fake server (Ctrl-C) and start it with each name. Every start begins with sharing off, like PeakTock, so open Raycast, select the card and press Enter (**Connect PeakTock**) after each start, except `silent` and with no fake server:

| Command                                      | Expected card                                      |
| -------------------------------------------- | -------------------------------------------------- |
| no fake server running                       | "PeakTock isn't running"                           |
| `npm run fake-peaktock -- silent`            | "Today's stats aren't available" (after about 2 s) |
| `npm run fake-peaktock -- malformed`         | "Today's stats aren't available"                   |
| `npm run fake-peaktock -- error-unavailable` | "Today's stats aren't available"                   |
| `npm run fake-peaktock -- unknown-schema`    | "Update needed"                                    |
| `npm run fake-peaktock -- earlier-day`       | "No stats for today yet"                           |
| `npm run fake-peaktock -- no-data`           | "No typing yet today"                              |
| `npm run fake-peaktock -- no-baselines`      | Three values, no trend accessories, no `Daily avg` |
| `npm run fake-peaktock -- zero-accuracy`     | `0.0%` accuracy with an orange `↘` trend           |

In every case the card must load. It must not show "couldn't refresh".

### 5. Disconnect, a slow reply and a failed Disconnect

1. With `normal` served and the card showing stats, select the card, open ⌘ K and run **Disconnect PeakTock**. The card must show "Press Enter to connect PeakTock" at once, and the fake server prints `Sharing off.`
2. Stop the fake server and start `npm run fake-peaktock -- normal --slow`. Connect. Run **Reload Stats** and, within 1 second, **Disconnect PeakTock**. The card must not show stats again.
3. Stop it and start `npm run fake-peaktock -- normal --fail-disconnect`. Connect, then Disconnect. The card must show "Disconnect didn't finish" and no stats for at least 30 seconds. Stop the fake server, start `npm run fake-peaktock -- normal`, select the card and press Enter: it must show "Press Enter to connect PeakTock".
4. Quit Raycast and start it again. Record what the card shows before and after its first refresh.
5. Connect again. Then remove the card in Manage Widgets without Disconnect, add it again, and record whether it shows stats (sharing stays on until the fake server or PeakTock stops).

### 6. Background refresh and sleep

1. Restart the fake server with `missing-metric` and Connect the card. Leave Raycast hidden for more than 5 minutes. Open Raycast. Record whether the card already shows `-- WPM`.
2. Put the Mac to sleep, wake it, open Raycast and record what the card shows. Watch for any macOS or Raycast access prompt the first time the card connects.

When done, stop the fake server.

### 7. Real stats from PeakTock

1. Build and run PeakTock (Developer ID, Debug or Release). Type a few sentences.
2. Open Raycast. The card must show "Press Enter to connect PeakTock". Press Enter. Compare the card's WPM and accuracy with the PeakTock menu bar, and words typed with the Overview daily total.
3. Run `ls -l ~/Library/Application\ Support/PeakTock\ Raycast/`. Expected: only `peaktock.sock` (mode `srw-------`), in a folder with mode `drwx------`. An empty `peaktock.sock.lock` from an earlier draft can be deleted.

### 8. Quit, crash and reset

1. Quit PeakTock. The socket must be gone and the card must show "PeakTock isn't running" at its next refresh.
2. Start PeakTock: the card must show "Press Enter to connect PeakTock" (sharing starts off on every launch). Connect, then end PeakTock with `kill -9`. The socket node remains. Start PeakTock again: the card must again show "Press Enter to connect PeakTock", and stats after Connect.
3. Run **Reset Stats** in PeakTock. The card's next refresh must show the reset values.

### 9. Debug and Release together

Start one build, then the other. Run `log stream --predicate 'subsystem == "com.peaktock.app"' --level info | grep raycast.stats` while starting the second one. Expected: `raycast.stats.another_instance_serving`, and the card keeps answering from the first build. Quit the first build: the card shows "PeakTock isn't running" until the second build is relaunched.

### 10. About text

Open PeakTock's About sheet (Developer ID build). Check that the PeakTock Today paragraph is readable and matches this README.
