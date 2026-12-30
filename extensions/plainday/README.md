# Plainday for Raycast

A keyboard-driven calendar and a task timer in Raycast, the companion to [Plainday](https://github.com/frankreporting/plainday), a plugin for Obsidian. **Mac only, macOS 14 or later.**

| To use | You need |
| --- | --- |
| The calendar: Navigate Calendar and the Next Event widget | Your calendars in macOS's Calendar app, and Raycast allowed to read them. No Obsidian |
| Create with Google Meet, in New Event | A Google calendar, and [your own Google Cloud project](#google-meet), about 15 minutes to set up once |
| The timer: Timer, Start Timer and the Timer widget | [Obsidian](https://obsidian.md) with Plainday, and your vault's folder in the *Vault* setting |
| Log, daily, weekly and monthly notes from the calendar | The same, with Plainday 0.3.1 or later and Obsidian's command line interface [turned on](#obsidian) |

## Get started

1. Run **Navigate Calendar** and allow access to your calendars when macOS asks. If you said no, turn Raycast on in System Settings › Privacy & Security › Calendars.
2. If you use Plainday, choose your vault's folder in the extension's *Vault* setting. That turns on the timer and the calendar's Obsidian actions.
3. To add the widgets, run Raycast's **Manage Widgets** and find *Next Event* and *Timer*.

## Commands

| Command | What it does |
| --- | --- |
| **Navigate Calendar** | A keyboard-driven month view of your macOS calendars, with each day's events, search, one-line event creation and your Obsidian notes |
| **Timer** | Shows the running timer in its subtitle: `⏱ since 9:40am · Draft the proposal`, or `No timer running`. Raycast refreshes it every minute. Select it to **stop** the timer; with none running, it opens Start Timer |
| **Start Timer** | Starts a timer on one of today's open tasks or events, stopping the one that's running |

It also has two widgets, cards above Root Search: [**Timer**](#the-timer-widget), the running timer, and [**Next Event**](#the-next-event-widget), your next event with a click to join it.

## Navigate Calendar

- One row per day, flowing continuously across months, with a month grid (today ringed in red, the selected day in a solid circle, each circle holding the day's calendar-colored dots, week numbers, light and dark mode, always six weeks tall) and, in the detail pane under it, the date and that day's events in columns
- If a month's grid can't be drawn, its place says so and ⌘R tries again; the days and their events still work
- Calendar sets (named groups of calendars) and single-calendar filters, picked from the dropdown by the search bar (⌘P), which also shows the month you're on ("Work · Oct 2026")
- Search event titles, calendars and locations within ±12 months of where you are. Matching days are listed in date order at full width (date, event, calendar, start time), and a search opens on the first match on or after the day you were on, so ↑ goes back in time and ↓ forward. Clearing the search returns to that day, or stays on the match you moved to. Today, Go to Date and the day, week and month keys leave the search and land on the day you picked
- Create events from one line of text, with a live preview, `/` calendar picking and conflicts shown for that day, or with a Google Meet link (⌘↵)
- Go to Date with natural language ("in 2 weeks", "oct 10")
- Per-event actions: join meeting, open in Calendar, copy details
- Obsidian: open or create an event's log note, and the day's daily, weekly and monthly notes (uses the Obsidian CLI and Plainday)

### Keys

| Keys | Action |
|---|---|
| ↑ / ↓ | Previous / next day |
| ⇧← / ⇧→ | Previous / next day |
| ⇧↑ / ⇧↓ | Previous / next week |
| ⌥← / ⌥→ | Previous / next month |
| ⌘T | Today |
| ⌘G | Go to Date |
| ⏎ | Show the day's events (start times in the list, the full time in the detail) |
| ⌘⏎ | Join the day's next meeting |
| ⌘R | Refresh, or try again when a month couldn't be drawn |
| ⌘N | New event (one line: `Lunch Fri 12:30-1:30 at Blossom /home`) |
| ⌘↵ (in New Event) | Create it in Google Calendar with a Google Meet link |
| ⇧⌘C / ⌥⌘C / ⌥⇧⌘C (on an event) | Copy its meeting link / title / details |
| ⇧⌘N / ⌘E / ⌃X | New / edit / delete calendar set |
| ⇧⌘L | Open log note |
| ⇧⌘D / ⇧⌘W / ⇧⌘M | Open daily / weekly / monthly note |

New Event reads times the short way too: `4p`, `9a`, `6-7am`, `11-12pm`. With no am or pm, a start from 1 to 6 is the afternoon, 7 to 11 the morning, and 12 noon. A number right after a date is a time: `Lunch Nov 18 10-10:30`, `Call tomorrow 3-4`. The colon is optional: one or two digits are the hour, and three or four are the hour and then the minutes, so `10-1030` is 10 to 10:30 and `tomorrow 130` is 1:30. A number on its own, as in `Room 130`, stays in the title.

An event can end on a later day: `Trip Fri 9am to Sun 5pm`. An end day with no time, as in `Trip Fri 9am until Sunday`, ends at the start's time. With no start day, as in `Trip 9am to Sun 5pm`, it starts on the selected day and ends on the next Sunday after it. A range up to midnight ends that night: `Trip Fri 4pm to midnight` ends Friday night, and `Trip Fri 9am to Sat midnight` ends Saturday night. If the end date is before the start, the event stays on its first day, and the preview says so.

In New Event, `/` lists your calendars, each with a short name you can type instead of picking it, such as `/home`. Calendars with the same name get their account added (`/home-icloud`), and a number if that repeats too. Names with no Latin letters or digits are numbered: `/calendar`, `/calendar-2`.

### Google Meet

⌘↵ in New Event creates the event in Google Calendar with a Google Meet link, rather than through Calendar. It works on any Google calendar in Calendar. A confirmation then shows the link and copies it; ↵ joins. The month view shows the event once Calendar syncs it from Google.

It needs a Google Cloud OAuth client, set up once:

1. In a Google Cloud project, enable the **Google Calendar API**.
2. Set up the OAuth consent screen with Audience **External**, and publish it to **In production**. (In Testing, Google signs you out after 7 days.)
3. Add the scope `https://www.googleapis.com/auth/calendar.events`.
4. Create an OAuth client ID of type **iOS** with bundle ID `com.raycast`, and paste it into Navigate Calendar's **Google Client ID** setting.

The first ⌘↵ on a calendar from each Google account asks you to sign in to that account. Pick the account that owns the calendar: the created event shows which account made it. Google shows an "unverified app" warning the first time, and asks which access to allow; leave calendar events checked. Events are created with no guests and no invitations. If a sign-in doesn't come back (a closed browser tab, or a Workspace that blocks the app), press Cancel on the toast.

### Obsidian

With Plainday, the extension can open, create and update notes in your vault:

- **Log notes** (`⇧⌘L`): open an event's log note, or create one. A new log is filed with its project or area and linked from the event in your daily note.
- **Daily, weekly and monthly notes** (`⇧⌘D`, `⇧⌘W`, `⇧⌘M`): open the selected day's note, or create it if it doesn't exist. `⌘Z` in a note you just created takes it back.
- **Time entries:** start and stop [timers](#timer-and-start-timer) in today's daily note.

Plainday adds the properties it needs to each note it creates. Your own templates can add to them, including templates that use the Templater plugin.

To set it up, choose your vault's folder in the *Vault* setting and turn on the command line interface in Obsidian › Settings › General.

### The Next Event widget

A card above Root Search with the event that's on now, or the next one: its title, and under it its time and how long until it starts or ends. To add it, run **Manage Widgets** in Raycast, find *Next Event* under Plainday and press `↵`. It needs Raycast 2.16 or later.

- **Click the card, or press `↵` on it,** to join the meeting. With no meeting link, the event opens in Calendar.
- **`⌘K` on the card** has *Join Meeting*, *Open in Calendar* and *Open Log Note* (`⇧⌘L`).
- **If Raycast can't read your calendars yet,** the card says *Calendar access needed*. Click it, or press `↵` on it, and macOS asks for permission. The card never brings that up by itself.
- **It shows the calendars Navigate Calendar is set to:** pick a set or a single calendar in its dropdown (⌘P), and the card follows.
- **Which event:** the timed event that's on now, or the next to start. All-day, declined and canceled events are skipped, and an event that's on now stays until the next one is 10 minutes away. It looks a week ahead.
- **Open Log Note with Obsidian closed** opens the vault first. If that takes longer than about 20 seconds, the card says to try again, since Raycast gives a card's action 30 seconds.

## Timer and Start Timer

They edit today's daily note the way Plainday's ⌘T (*Toggle time entry*) does: a timer is a `- 3:00pm - ` line under a task or event, and stopping it fills in the end time. This works whether Obsidian is open or not.

**If today's note is open in Obsidian,** pause typing for a couple of seconds before you start or stop a timer in Raycast. The timer edits the note's file, and text you've only just typed can conflict with that.

**Only one timer runs at a time.** Starting a timer while another runs switches: the running one ends at this minute and the new one starts at the same minute, so no time is counted twice. If the running one is from an earlier day, or has run 12 hours or more, its note opens in Obsidian to type the end time, and nothing else changes: the new timer doesn't start.

**Start Timer** lists today's open tasks and events, with any running timer at the top. A sub-task isn't listed: its time is its task's. `↵` on a task starts its timer (stopping the running one), `↵` on today's running timer stops it, `⌘O` opens today's note in Obsidian.

- **Keep Timer in view:** in Raycast's root search, mark Timer as a favorite (`⌘⇧F`) and drag it to the top of Favorites, so the running timer shows every time you open Raycast.
- **A timer left running on an earlier day** (the last month's daily notes are checked) shows as `⚠ Running since 2026-09-19 3:00pm`. Selecting it, or starting another timer, opens its note in Obsidian to type the end time.
- **The Timer row shows when the timer started,** not the time so far: Raycast refreshes a command's subtitle at most once a minute, so a running time would fall behind. A start or stop refreshes it right away. The widget shows the time so far.
- **On a new install,** the first time you select Timer while one is running, it says the timer is still running and leaves it so, since Raycast labels that press “Activate Background Refresh”. From then on, selecting it stops the timer.

### The Timer widget

A card above Root Search with the running timer: the time in large type, ticking every second, with the task and its project or area under it. A narrow card cuts off a long line. To add it, run **Manage Widgets** in Raycast, find *Timer* and press `↵`. It needs Raycast 2.16 or later.

- **Click the card, or press `↵` on it,** to stop the timer. With none running, it opens Start Timer.
- **`⌘K` on the card** also has *Start Timer*, to switch tasks, and *Open Daily Note in Obsidian* (`⌘O`).
- **A timer left running on an earlier day** shows with ⚠ and when it started. A click opens its note in Obsidian to type the end time.
- **The seconds count from the start of the entry's minute,** since entries keep only minutes: a timer started at 3:00 and 40 seconds shows `0:40` right away.
- **A timer started or stopped in Obsidian** reaches the card within about a second while it shows. While Raycast is hidden, the card reads the vault every 10 seconds.
