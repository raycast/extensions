# Meantime

Greenwich Mean Time for the epochs; meanwhile, in Tokyo, for the zones. Type a
time, a timestamp or an epoch and see it in every zone you care about, with each
zone's day drawn as a track: night, daylight from the real sunrise and sunset,
working hours, and where the moment falls.

Made for reading logs and planning calls: paste a FILETIME from an incident, a
Discord snowflake or a whole syslog line, or just type `thu 5pm ET`.

## Convert Selected Text

Select a timestamp, an epoch or a whole log line in any app, run Convert
Selected Text (give it a hotkey), and Convert Time opens already reading it.
Nothing selected shows now instead. Selections are cut at 500 characters.

## Convert Time

The main command, with an optional argument, so it works straight from root search
(`Convert Time`, Tab, `1700000000`) and as a Raycast fallback command.

It reads (`src/reader.ts`, with about a hundred cases in `src/reader.test.ts`):

- **Epochs and their cousins:** Unix seconds, milliseconds, microseconds and
  nanoseconds; Windows FILETIME (LDAP, Active Directory); WebKit / Chrome time;
  Apple absolute time (Cocoa) in seconds or nanoseconds; HFS+; GPS; Excel dates;
  Julian days; hex (`0x6553F100`); compact dates (`20261124`).
- **IDs that carry a time:** Discord and X (Twitter) snowflakes, MongoDB ObjectIds,
  UUID versions 1, 6 and 7, ULIDs.
- **Timestamps:** ISO 8601 (with or without a zone, week dates `2026-W48-2`,
  ordinal dates `2026-328`, basic `20261124T140000Z`), log4j and Python's comma
  milliseconds, Go's `time.String` (monotonic clock and all), Postgres, X.509
  UTCTime and GeneralizedTime, email (RFC 2822), HTTP and cookie dates, web
  server logs, Kubernetes klog, ctime and git dates, Unix `date`, syslog,
  nginx's `2026/11/24 14:00:00`, Windows' `11/24/2026 2:00:00 PM`, macOS's
  "Tuesday, November 24, 2026 at 3:45:00 PM PST".
- **A whole log line:** paste it and it finds the timestamp inside.
- **English, the way people write it:** `3pm`, `3 p.m.`, `15h30`, `at 3`,
  `half past three`, `quarter to five`, `3 o'clock`, `around 3ish`, `noon`,
  `8 tonight`, `this morning`, `last night`, `eod`, `yesterday at 3pm`,
  `day after tomorrow 9am`, `next tuesday 10am`, `last fri noon`,
  `Nov 24th at 3`, `24 November 2026 15:45`, `11/24/26 2:00 PM`, `in 2h`,
  `an hour and a half ago`, `2 days ago at 3pm`, `3 hours from now`, `next week`.
- **Zones** by IANA name, abbreviation (IST, JST, CET…), city, country or spoken
  name (Pacific Time, Eastern), or offset (`GMT+5:30`, `UTC-8`, `+0530`).

Timestamps with no zone are read as UTC, as logs usually are; a person's `3pm` is
your own time. When an input could mean more than one thing (a bare `at 3`,
`11/05/2026`, a ten-digit number that's also GPS time, a zoneless timestamp), it
shows the likeliest and offers the rest under **Read As…** (⌘R).

It shows how it read the input, then your pinned zones west to east, plus the zone
you typed if it isn't pinned. The side panel draws every zone's day, then the
full reading and a table of ISO 8601, epoch and RFC 2822.

## Keys

| Keys | Does |
|---|---|
| ↵ | Copy the time, with the day, place and offset |
| ⇧⌘C | Copy every zone, one line each, for pasting into a message |
| ⌘I, ⌘E | Copy ISO 8601, copy epoch |
| ⌘], ⌘[ | Every zone an hour later, earlier |
| ⌥⌘], ⌥⌘[ | 15 minutes |
| ⇧⌘], ⇧⌘[ | A day |
| ⌘0 | Back to now |
| ⌘R | Read As: the other things the input could mean |
| ⌘N | Add Zone: every zone, by city, abbreviation or offset |
| ⌘T | Keep this zone at the top (Local starts there) |
| ⌥⌘↑, ⌥⌘↓ | Move a zone up or down (in My Order) |
| ⇧⌘P | Pin or unpin the zone |

Pins start as Local and UTC. Two preferences: **Order** (West to East, East to West, or My Order) and a 24-hour clock. Whatever the order, the zone kept at top stays first.

## Notes


- Sunrise and sunset come from each zone's coordinates in the tz database's
  `zone.tab` (public domain), bundled in `src/coords.ts`, and NOAA's formula. UTC
  has no place, so it gets a plain 6 to 18 daylight band.
- Times use Luxon (MIT).
- The icon is the Meridian: a globe split into night and day by the prime meridian,
  the line Greenwich Mean Time is measured from.
