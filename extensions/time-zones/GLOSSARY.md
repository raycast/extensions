# Time Zones

A Raycast extension that lets one person keep an eye on the current time in several time zones, through a widget in Root Search and a command for managing which zones appear.

## Language

**Time Zone**:
A region's rule for converting universal time into local clock time, including its daylight saving changes. Identified by its region name (e.g. Asia/Tokyo), never by a fixed offset.
_Avoid_: Offset, UTC+9, timezone (one word)

**Clock**:
One saved pairing of a Label and a Time Zone, shown as a line on the widget. Several Clocks may share a Time Zone, and their order is chosen by the person.
_Avoid_: Entry, zone, city, timezone entry

**Relative Day**:
Whether a Clock's current date is Today, Tomorrow or Yesterday compared with the person's own local date.
_Avoid_: Day offset, date label, day difference

**Label**:
The free-text name a person gives to a Time Zone so it reads naturally on the card, such as a city ("Tokyo") or a person ("Aiko"). Defaults to the Time Zone's city name.
_Avoid_: Name, title, nickname
