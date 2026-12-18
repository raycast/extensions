# Conf Now

Join the video call of your current or next calendar event, or start a new
one, straight from Raycast.

- **Join Conference** shows today's calendar events around the current time
  that have a conference link (Zoom, Google Meet, Teams, Slack, GoToMeeting,
  Webex, UberConference, ...). Press Enter to join.
- **Create Conference** starts a new Google Meet, Zoom or Microsoft Teams
  meeting.

Type `conf` in Raycast to reach both commands.

## Which events are shown

- Events whose start time is within ± _Time Threshold_ minutes (default 20) of now,
  plus the most recently ended event.
- If nothing is upcoming, events from earlier today are shown (most recent first).
- If nothing is upcoming or past, all of today's events with a conference URL are shown.
- All-day events are always listed last.
- When an event has several links, the domain listed earlier in _Conference Domains_ wins.

## Actions

| Action                     | Shortcut |
| -------------------------- | -------- |
| Join Conference            | Enter    |
| Open in Browser (https)    | ⌘ Enter  |
| Copy Conference URL        | ⇧ ⌘ C    |
| Reload Events              | ⌘ R      |
| Open Extension Preferences |          |

## Create Conference

| Service         | Opens                                                      |
| --------------- | ---------------------------------------------------------- |
| Google Meet     | A new meeting room (`meet.google.com/new`)                 |
| Zoom            | A new instant meeting (`zoom.us/start/videomeeting`)       |
| Microsoft Teams | The new meeting form (`teams.microsoft.com/l/meeting/new`) |

Only services whose domain is listed in _Conference Domains_ are shown (all
three if none match). Press Enter to create, or ⇧ ⌘ C to copy the link. Google
Meet respects the _Direct Links_ preference and opens in the desktop app.

## Preferences

- **Conference Domains** — comma-separated domain patterns (wildcards supported), in order of precedence.
- **Calendars** — comma-separated calendar names; blank means all calendars.
- **Time Threshold (minutes)** — default `20`.
- **Time System** — 12-hour or 24-hour.
- **Direct Links** — open Zoom (`zoommtg://`), Teams (`msteams://`) and Google Meet
  (via a desktop app such as a WebCatalog app) without the browser.
- **Google Meet Desktop App Name** — default `Google Meet`; falls back to the browser if the app is missing.
- **Use icalBuddy** — read events with `icalBuddy` (`brew install ical-buddy`) instead of EventKit.

## Calendar access

Events are read through EventKit with `osascript`. On first run macOS asks to
grant Raycast access to Calendars. If you denied it, enable Raycast in
System Settings → Privacy & Security → Calendars.

## Development

```bash
npm install
npm run dev
```

## Credits

Event matching and URL handling are based on the Alfred workflow
[Open Conference URL](https://github.com/caleb531/open-conference-url)
by Caleb Evans, licensed under MIT. See [LICENSE](LICENSE).
