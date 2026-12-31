# Catenary Changelog

## [Fix Nearby Departures] - {PR_MERGE_DATE}
- Fix nearby departures failing with "Unexpected end of JSON input" by moving to Catenary's current departures API
- Show an error with a "Try Again" action when departures can't be loaded, instead of "No nearby departures"
- Hide trips that end at the stop

## [Initial Release] - 2025-12-15
- View nearby departures
- Filter by mode
- Merge stops and consolidate bays
- Filter circular trips
