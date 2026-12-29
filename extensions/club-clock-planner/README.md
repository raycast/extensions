# Club Clock Planner

Run **Plan Club Rounds** to check whether everyone can finish before the room closes. The planner budgets both players’ clocks, adds time for clearing the table and places breaks between rounds. All calculations run locally. It needs no account, calendar, player list or network connection.

## Use it at the club

1. Enter the start time, number of rounds and minutes per player. Leave **Room Closes** blank for an open-ended event.
2. Select **Increment**, **Simple Delay** or **Fixed**. Enter the extra seconds per turn and expected turns per player when applicable.
3. Enter reset and break times in minutes. Choose **Preview Schedule** (⌘ Return on Mac).
4. Check the last buffer end against the booking. If a shorter break would work, the preview shows the largest whole-minute break that fits. The original times stay visible so you can compare the options.
5. Press Escape to adjust a value. Use **Copy Schedule** to share the timetable, or choose **Copy Finish Time** from Actions for a short reply.

## Can five rounds fit in the room?

The room is available from 18:30 to 20:15. In Raycast, enter 20:15 in
**Room Closes**. Use five minutes per player and a
three-second increment. Plan for 40 turns by **each** player. Allow two minutes
to collect a result and reset the table, and five minutes between rounds.

- The two clocks start with 600 seconds in total.
- 80 turns at three seconds allow 240 more seconds, giving a 14-minute playing
  budget. Add two minutes for reset to reserve 16 minutes per round.
- Five rounds use 80 minutes. Four breaks add 20. The room has 105 minutes,
  so this plan leaves five minutes free.

| Round | Start | End of playing budget | Reset complete |
|---:|---|---|---|
| 1 | 18:30 | 18:44 | 18:46 |
| 2 | 18:51 | 19:05 | 19:07 |
| 3 | 19:12 | 19:26 | 19:28 |
| 4 | 19:33 | 19:47 | 19:49 |
| 5 | 19:54 | 20:08 | 20:10 |

Try 60 turns per player. Each game now receives an extra two minutes and the
last reset ends at 20:20. The same booking is five minutes short. Shortening
each of the four breaks by one minute would still leave a one-minute overrun.
Leave time to clear the room if that is part of the booking.

![Five rounds overrun the booking by five minutes. The alternative keeps every clock unchanged.](media/room-overrun.jpg)

### Fit the booking without guessing

Enter a closing time to see how many full rounds fit with the current
settings, up to 24. With 60 turns per side, five 18-minute blocks take
90 minutes before breaks. The 105-minute booking leaves 15 minutes for
four gaps. Each break can last at most three whole minutes. Set it to
three and the last reset ends at 20:12. The planner reports that option
without changing the original five-minute schedule.

When a schedule is late, compare the proposed finish with the original
in the copied plan. If even removing every break is insufficient, the
report tells you how much time you still have to find. Reducing the
round count might be more realistic than shortening games. The calculation
never drops the last reset or rounds a partial minute up.

![The same rounds fit with three minutes left for cleanup.](media/room-fit.jpg)

## Choose a clock

**Increment.** Each player gets a time credit per planned turn. Unused credit
can accumulate. This model reserves one credit for each turn entered, even if a
last credit goes unused or the game ends early. For examples of what players
mean by 3+2 and 5+3, see the [Chess Moment guide to blitz and rapid time controls](https://boardgammon.com/blog/chess/blitz-vs-rapid-chess/).
Poyesh Software develops Chess Moment. A tournament's classification convention and your expected number of turns
answer different questions.

**Simple delay.** A turn can consume up to the delay before the main time runs
down. Any unused allowance expires at the end of that turn. With a five-second
delay, a two-second turn uses only two seconds of wall time. This planner
budgets the full delay each turn, so an increment and a delay of the same size
produce the same schedule. Actual play can differ.

**Fixed time.** Two ten-minute clocks reserve twenty minutes per round.
There is no turn allowance. Raycast ignores
the seconds and turns fields in fixed mode, even when they are blank.

## Tricky cases

- At 23:50 a single round with five minutes per side, one second per turn,
  21 turns each and a two-minute reset finishes at **00:02:42 (+1d)**.
  A 00:02 closing time is 42 seconds too early. The planner retains seconds
  internally and in copied text.
- An empty closing time means no deadline. Equal start and closing times
  represent a booking ending the next day. Enter 24-hour times such as 08:05.
- Include cleanup in the last reset. Breaks only occur between rounds.
  Players at different tables play simultaneously. Plan staggered waves
  separately. A slow game can delay every later round.
- Whole numbers only. Choose 1–24 rounds, 1–240 base minutes per player,
  0–180 added seconds, 1–300 turns per side, 0–60 reset minutes and 0–120
  break minutes. Local clock changes, adjournments, arbiter pauses, multiple
  time stages and travel between venues require a separate check.

## Verify an adjustment

On the first preview, note the closing time. Press Escape and change only **Turns per Player**. The room deadline should still be there. Preview again, then change only **Break Minutes**. The new finish should reflect both edits. If the event has a strict cutoff, compare the copied schedule with your booking before distributing it.

## Check the calculation

With Node.js 24 and npm, run the following in the extension directory.

```sh
npm ci
npm test
npm run lint
npm run build
```

The [test suite](tests/clock.test.mjs) checks midnight, precision, invalid input and room capacity. To check a live build, open **Plan Club Rounds**, try the three worked schedules above, and compare the copied text with the last row. Rounds count sessions at one table. Ten simultaneous tables do not make an event ten times longer.

Released by Poyesh Software under the [MIT license](LICENSE). Developed with AI assistance.
