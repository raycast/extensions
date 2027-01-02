# Salah Times

Islamic prayer times in Raycast: a countdown to the next prayer, today's times, and the week ahead.

## Widgets

- **Next Prayer** counts down to the next prayer. The bar fills from the previous prayer to the next, and turns orange in the last 10 minutes.
- **Today's Prayers** lists the previous prayer, the next one (highlighted), and the ones after it. Wider cards also show the Hijri date, the next White days (the 13th to 15th of the month) and the next of Ramadan, Eid al-Fitr or Eid al-Adha.

Click either card to open **Prayer Times This Week**.

On Fridays Dhuhr shows as Jumu'ah. During Ramadan, Fajr shows as "Suhoor ends" and Maghrib as "Iftar" (turn off "Ramadan mode" to keep the usual names).

## Location and privacy

Prayer times are calculated on your Mac with the [adhan](https://github.com/batoulapps/adhan-js) library. The network is only used to find where you are:

- **With no city set**, the extension sends a request to ipwho.is, and if that fails get.geojs.io and then ipapi.co. Those services see your IP address and answer with its approximate location. It looks again every 6 hours.
- **With a Location set** in preferences (for example "Cairo, Egypt" or "Paris, TX"), only the city name goes to the [Open-Meteo geocoding API](https://open-meteo.com/en/docs/geocoding-api), once. Your IP address isn't sent to a location service.

The location is stored in Raycast's local storage on your Mac and nowhere else. The extension has no analytics.

## Preferences

- **Location**: a city, optionally with a country or US state after a comma. Leave it empty to detect your location.
- **Calculation Method**: "Automatic (by region)" picks the method most mosques use in your country. You can choose any of the standard methods instead.
- **Asr Method**: Standard (Shafi'i, Maliki, Hanbali) or Hanafi.
- **Prayer Names**: transliterated, Arabic, or both.
- **After Isha**: count down to Fajr, or to the start of the last third of the night and then Fajr.
- **Ramadan mode**: on by default.
- **Hijri Adjustment**: shift the Hijri date by up to 2 days to match your local moon sighting.
