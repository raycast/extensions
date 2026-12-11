# Glow Timer

Timers that don't shout. When a timer ends, a thin outline with rounded corners softly pulses around the edge of your screen, so you notice it without a popup stealing focus. While it runs, a live countdown sits in your menu bar next to the battery and clock.

## Commands

- **Start Glow Timer**: type a duration and an optional label, for example `25m` `Deep work`. Accepts `25` (minutes), `90s`, `5m`, `10 mins`, `1 hour`, `1h30m`, `1.5h`, `10:00` and `1:05:00`.
- **Manage Glow Timers**: running timers with live countdowns, cancel or restart, and quick presets. Type `20m standup` in the search bar to start one.
- **Preview Glow**: shows the edge pulse right away so you can tune the look.
- **Dismiss Glow**: turns the pulse off immediately.

Tip: give Start Glow Timer an alias like `t`, so `t 25m focus` starts a timer.

## In the menu bar

One item next to your battery and clock covers all your timers:

- It shows the countdown of the timer ending soonest, with **+N** when more are running, and turns into a green ✓ **Time’s up** when one finishes.
- Click it to see every timer. Click a timer in the list to dismiss it: a running timer is cancelled, a finished one stops glowing. **Dismiss All** clears everything.

## Preferences

- **Glow Color**: Success Green by default, plus a set of calm colors and a custom hex option
- **Line Width**: hairline to bold
- **Glow Duration**: 5 seconds up to "until dismissed"
- **Animation**: soft pulse or steady
- **Menu Bar Countdown**: show or hide the live countdown in the menu bar
- **Sound**: optional macOS system sound

## Notes

- Works on every connected display, over full-screen apps, and never takes focus or blocks clicks.
- Timers keep time across sleep: if your Mac was asleep when a timer was due, it fires as soon as it wakes.
- No extra permissions are needed. The overlay is drawn with built-in macOS frameworks through `osascript`.
