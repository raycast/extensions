# Leaf Calendar

A Raycast extension to access Leaf Calendar with your Raycast workflow.

You can see your agenda, set up scheduling links, and schedule events. You can also see all your calendars in one place.

Get Leaf Calendar from the [Microsoft Store](https://apps.microsoft.com/detail/9N0HS3527FG5).

## Introduction

The extension never touches your Google account or Leaf Calendar's database. It asks Leaf Calendar over Leaf Calendar's local API, and Leaf Calendar answers with what it would show you. Edits go through Leaf Calendar, so they're synced and protected the same way as edits you make in the app.

### Prerequisites

- Windows
- [Leaf Calendar](https://apps.microsoft.com/detail/9N0HS3527FG5) running and signed in to Google
- **Settings › Connected apps › Allow other apps to connect** turned on in Leaf Calendar

## Getting Started

1. Turn on **Settings › Connected apps › Allow other apps to connect** in Leaf Calendar.
2. Run any Leaf Calendar command in Raycast.
3. Raycast shows a **Sign in with Leaf Calendar** screen. Press `Enter`, and Leaf Calendar asks whether Raycast can connect. Choose **Allow**. Raycast says you're signed in and takes you back to the command.

That's it! Leaf Calendar lists Raycast under **Settings › Connected apps**. Remove it there to cut it off.

> Leaf Calendar remembers the program that connected, which is Raycast's own copy of Node. Other Raycast extensions run in that same program, so once you allow one, the others can connect too.

## Commands

| Command | What it does |
| --- | --- |
| My Agenda | Your events from today on, grouped by day, with the selected event's details and guests in a side panel. Filter by calendar, join meetings, edit or delete events, and open them in Leaf Calendar. |
| Create Event | Add an event to any calendar you can edit: start and duration, location, Google Meet, description, and guests (type a name or email in Add Guest and Leaf Calendar suggests people you meet with and your Google contacts). |
| Join Next Meeting | Joins the meeting Leaf Calendar's join shortcut would pick. Give it a hotkey. |
| Find a Time to Meet | Your free times for the next two weeks (working hours minus busy events), cut into slots of the length you pick in the command's preferences. Add Custom Time for a time of your own. Select the ones to offer, then Copy & Save: the times go on your clipboard in your Leaf Calendar share message and stay on your calendar in Leaf Calendar. Pick a Cal.com link in the search bar to give each time its own booking link. |
| Scheduled Windows | Time windows you offered, from Find a Time to Meet or Leaf Calendar's share panel. Book one (an event with your guests, or a booking on the link) or delete them. |

## Shortcuts

| Action | Shortcut |
| --- | --- |
| Join Meeting (or Open in Leaf Calendar) / Select Time / Book a Time | `Enter` |
| Open in Leaf Calendar / Copy & Save | `Ctrl` `Enter` |
| Open in Leaf Calendar / Show Scheduled Windows | `Ctrl` `O` |
| Open Day in Leaf Calendar | `Ctrl` `Shift` `O` |
| Edit Event | `Ctrl` `E` |
| Create Event / Add Custom Time | `Ctrl` `N` |
| Delete Event / Delete Scheduled Windows | `Ctrl` `X` |
| Clear Selection | `Ctrl` `Shift` `X` |
| Copy Meeting Link | `Ctrl` `Shift` `C` |
| Copy Title | `Ctrl` `Shift` `.` |
| Show / Hide Details | `Ctrl` `Y` |
| Refresh | `Ctrl` `R` |

## Widgets

| Widget | What it does |
| --- | --- |
| Agenda | What's on now and next in Root Search, up to 12 events. Click an event to join its meeting or open it in Leaf Calendar. Set how far ahead it looks with **Agenda Length** (3 days by default). If Raycast isn't allowed to connect yet, choose **Connect to Leaf Calendar** on the card. |

## AI

Mention `@leaf-calendar` in Raycast AI to ask about your schedule or change it, like "what's on tomorrow?", "add lunch with Sam on Friday at noon", "move my 3 PM to 4" or "when am I free for an hour this week?". Raycast asks before anything is created, changed, deleted or joined.

| Tool | What it does |
| --- | --- |
| Get Calendars | Lists your calendars and which ones can take new events. |
| Get Events | Lists events between two dates, by calendar or title. |
| Get Event Details | Reads one event's description and guests. |
| Search People | Finds a guest's email among people you meet with and your Google contacts. |
| Find Free Times | Finds free stretches between two dates, at least a given length. |
| Create Event | Adds an event, with location, notes, guests and Google Meet. |
| Update Event | Changes an event's title, time, calendar, location, notes, guests or Google Meet. |
| Delete Event | Deletes an event. |
| Join Meeting | Opens an event's meeting link, or the next meeting's. |

## Preferences

- **Agenda Length**: how many days My Agenda shows, from today. 7 by default.
- **Time Slots** (Find a Time to Meet): how long each offered time is, from 15 minutes to 2 hours, or the whole free stretch. 30 minutes by default. A booking link uses its own length.

## Documentation

- [Leaf Calendar Local API](https://github.com/artistro08/leaf-calendar/blob/main/docs/api.md)
