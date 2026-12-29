# Reassign for Raycast

A keyboard-first companion for [Reassign](https://reassign.app) — the circular
24-hour dial planner. See your day, schedule activities in plain words, check off
your plan, and keep your current activity in the menu bar, all without a browser.

**Companion, not client.** It talks to the Reassign public REST API (`/api/v1`)
over OAuth. It never holds an admin token; the API enforces ownership on the server.

## How it differs from calendar tools

This is **not** a calendar assistant or a standalone scheduler. It requires a
[Reassign](https://reassign.app) account and mirrors your Reassign plan — its
activities, areas, activity types, and reflections. Unlike tools that create events
in Google or Outlook Calendar (for example Reclaim) or that manage their own
weekly schedule, this extension is a keyboard surface for the Reassign planner
you already use: glance at your dial day, capture activities, and check them off.

## Commands

- **Agenda** — today’s plan by default, with a week view (`⌘⇧W`, or `Ctrl+Shift+W` on Windows, toggles).
  Your explicit day/week choice is remembered.
  Day view sorts activities into Now / Up next / Later / Done, with check-off for past days,
  edit (including the calendar home and mirrors), move, shift, and delete.
  Filter by area or activity type, or hide non-blocking and reference activities. `⌘F` (`Ctrl+Shift+F` on Windows) searches activities by name, from the last 7 days to the next 30. A **Join**
  action opens an activity's meeting link.
- **Add Activity** — one capture. An explicit date and time schedules the
  activity; a name with no time saves to the Inbox. Use native Start and End date-time pickers (for example, “tomorrow at 10am”);
  expand details for area, activity type, time use, notes, and calendars. The primary
  action follows your entered times. Duration appears when either Start or End is
  missing (`90m`, `1h30`, or `1 hour 30 minutes`); with both filled, it is calculated.
  A date without a time is an Inbox
  activity with a planned date; a duration without a time offers **Find a Time** and
  lists open slots to choose from. Successful saves return to Raycast.
  **Save to Inbox** sends the text to Reassign AI, which splits it into one or
  more Inbox activities. With no argument, the command uses every line of the
  selected text. A field you set in the form applies to every item. If the AI
  does not answer, the first line becomes the name and the other lines the notes.
  **Fill with AI** (`⌘⇧A`, or `Ctrl+Shift+A` on Windows) uses Reassign AI to suggest one new activity. Review the
  preview, choose **Use Suggested Activity**, edit any fields, then save. A scheduled
  activity needs no AI call.
  With a connected calendar, pick the calendar the activity publishes to (or keep
  it in Reassign only) and the calendars that get a one-way mirror copy.
  **Copies show** sets each copy to full details, private, or busy. Private and
  busy copies hide the title and the notes.
  A group has no calendar of its own, but **Block Time On** sends a busy copy
  of it to other calendars.
- **Ask Reassign** — ask Reassign AI to change your plan in plain words, for
  example “move gym to Friday”. Pick **One request** or **Brain dump**, and the day
  that “today” refers to. Reassign shows a preview first and saves nothing. Leave
  out the changes that you do not want, answer its questions, then apply the rest.
  The toast after an apply has an Undo button. **Ask a Follow-Up** sends your
  earlier requests too. In Agenda, **Break Down with AI** asks Reassign AI for
  checklist steps for one activity, with the same preview. The steps go to the
  checklist of that activity.
- **Inbox** — your saved activities with no time yet; schedule or remove them.
- **Search Activities** — search directly from Raycast, with an optional query argument.
  This is also available inside Agenda with `⌘F` (`Ctrl+Shift+F` on Windows).
- **Now** — the current activity in the menu bar, with the time remaining and a Join
  action. Raycast has no menu bar commands on Windows, so Now is macOS only.

## Getting started

1. Run any command and choose **Sign in** — Reassign opens in your browser to
   confirm the connection ("Verified by Reassign").
2. Your day loads. That is it.

## Requirements

- A Reassign account with an active subscription or trial.
- Raycast 2.4.1 or later on macOS or Windows.

## License

MIT.
