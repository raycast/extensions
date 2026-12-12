# Unroll Prayer Times

Prayer times in Raycast, from the makers of [Unroll](https://www.unrollapp.com/?ref=raycast), the prayer tracker for iPhone.

## Widgets

Add them with **Manage Widgets** and they sit at the top of Root Search, ready whenever you open Raycast.

- **Next Prayer**: a live countdown to the next prayer, in that prayer's color. During Fajr it counts down to sunrise, when Fajr's time ends.
- **Prayer Times**: the prayer that is on now and the ones after it, with their times.
- **Ramadan Countdown**: days until Ramadan. In Ramadan it counts down to iftar during the fast and to the end of suhoor at night.

## Commands

- **Show Prayer Times**: today and tomorrow, with how long until the next prayer.
- **Next Prayer**: a quick note with the next prayer and how long until it starts.
- **Show Next Prayer in Menu Bar**: the next prayer and a countdown in the menu bar.
- **Show Monthly Timetable**: every day of a month, with Ramadan days marked. Copy a day, the month, or the month as CSV.
- **Find Qibla**: the direction of the Kaaba from where you are, with a compass.

## Settings

- **City**: type your city, like `Copenhagen, Denmark`. Left empty, the extension uses the approximate location of your internet connection.
- **Calculation Method**: Automatic uses your country's own method (Diyanet in Turkey and Germany, UOIF in France, ISNA in the US and Canada, and so on) and the Muslim World League elsewhere. You can pick any of the 23 methods.
- **Asr**: Standard or Hanafi.
- **Time Format**: like your system, 24-hour or 12-hour.

## Where the times come from

Times come from the [AlAdhan API](https://aladhan.com/prayer-times-api). With the Diyanet method in Denmark they come from Diyanet's own calendar. A typed city is found with [Open-Meteo's geocoder](https://open-meteo.com/en/docs/geocoding-api), and an empty City setting asks [GeoJS](https://www.geojs.io/) for the approximate place of your connection. Nothing else leaves your Mac, and the extension keeps no analytics.
