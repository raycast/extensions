# Timeout - Screen Breaks

<img src="media/timeout-icon.svg" width="96" alt="Timeout icon" />

A Raycast extension for regular screen breaks. Set up as many timeouts as you like (an eye break every 20 minutes, a stretch break every hour, ...). When one is due, every display is covered by a fullscreen break screen with a countdown, and optional **Snooze** and **Skip** buttons.

Everything is configured in Raycast.

## Commands

| Command                      | What it does                                                                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Manage Timeouts**          | Lists all timeouts with a live countdown. Create, edit, duplicate, delete, enable / disable, take a break now, restart countdowns, pause and resume. |
| **Create Timeout**           | Form for a new timeout. Presets (Eye Break 20-20-20, Stretch Break, Pomodoro) are in the action panel of _Manage Timeouts_ (`⌘⇧N`).                  |
| **Customize Break Screen**   | Editor for the look of the break screen, with a live preview.                                                                                        |
| **Pause or Resume Timeouts** | Pauses all timeouts for the duration set in the preferences, or resumes them. Give it a hotkey.                                                      |
| **Timeout Menu Bar**         | Shows the time until the next break in the menu bar, with quick actions. Optional.                                                                   |
| **Timeout Scheduler**        | Runs in the background every minute and shows the break screen when a break is due. **It must stay enabled.**                                        |

## Widgets

Add them to the top of Raycast's root search via _Manage Widgets_.

| Widget         | What it shows                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Next Break** | A live countdown to the next break (or to the end of the running break, or of a pause), with a bar for the current interval. |
| **Timeouts**   | One ring per timeout that fills up until its next break.                                                                     |

Both have actions to take a break now, end a running break, pause / resume, restart all countdowns and open _Manage Timeouts_.

## Timeout options

- **Every**: working time between breaks, e.g. `20m`, `1h`, `1h 30m`
- **Break Length**: how long the break screen stays up, e.g. `20s`, `5m`
- **Message**: text on the break screen
- **Allow snoozing**, **Snooze For** and **Max Snoozes in a Row** (`0` = unlimited)
- **Allow skipping the break**
- **Notify about a minute before the break**
- **Active Days** and **Active From / Until** (e.g. weekdays 09:00 to 18:00; windows over midnight work too)

## Break screen editor

_Customize Break Screen_ lists every setting next to a preview of the break screen. Press `↵` on a setting to see its options; the preview follows the selected option, and `↵` applies it. Changes are used from the next break on, for all timeouts.

- **Theme**: ready-made color combinations
- **Background**, **Gradient**, **Text Color**, **Progress Color**: pick a color, or type a hex code such as `#2F5D43` into the search bar
- **Opacity**: how much of your screen stays visible behind the break screen; opens the extension preferences, where it is set
- **Font**, **Text Size**, **Progress** (bar, ring or none)
- **Timeout Name**, **Message**, **Countdown**: show or hide

_Show Full-Screen Preview_ (`⌘Y`) opens the real break screen for 10 seconds. _Reset to Default_ restores the original look.

## How breaks are scheduled

- When several breaks are due at once, the longest one is shown. A finished break also restarts the countdown of every timeout with an equal or shorter break, so a 5 minute stretch break counts as an eye break too.
- Snoozing postpones the break by the snooze time. After the maximum number of snoozes the snooze button is gone.
- Time away from the computer counts as a break (configurable): when there was no keyboard or mouse input for a while, or the Mac was asleep, countdowns restart.
- After a pause or outside the active hours, countdowns start from the beginning.

## Preferences

- Play a sound when a break ends
- Break screen opacity
- Count time away from the computer as a break, and how long that has to be
- Pause duration for _Pause or Resume Timeouts_

## How it works

The break screen is a small JavaScript for Automation script that `osascript` runs as a separate process. It opens a borderless window above everything else on every display, so it also works without Xcode or any extra install. When the break ends, or the user snoozes or skips it, the script writes a result file into the extension's support folder and quits; the scheduler picks the result up on its next run.

After every run the scheduler also refreshes the menu bar command, because Raycast only redraws a menu bar item when the command is launched.

As a safety net the break screen is always terminated one minute after it should have ended, so it can never lock you out of your Mac.

## Setup

After installing, open _Manage Timeouts_ once. Check in Raycast's extension settings that _Timeout Scheduler_ is enabled.
