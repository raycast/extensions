# IATA Code Decoder Changelog

## [Offline Airport and Airline Search] - {PR_MERGE_DATE}

- "Decode IATA Airport Code" now uses offline data from OurAirports, since the previously used API isn't available any longer
- Airport searches prioritize whole words and larger airports, and match plain spellings of letters such as ø, æ, and ł.
- Closed and under-construction airports are tagged and listed after open airports with the same relevance.
- New actions: Copy IATA Code (default), Copy Airport Details, and View on OurAirports. Open in Google Maps now searches by airport name and location.
- "Decode IATA Airline Code" now uses offline data from Wikidata, since the previously used API isn't available any longer
- New airline actions: Copy IATA Code (default), Copy Airline Details, Open Website, and View on Wikidata. Airline logos and the conditions-of-carriage link are no longer available.
- Remove the "Decode IATA Aircraft Code" command, since its API isn't available any longer.
- Update to the latest Raycast API and tooling.

## [Maintenance] - 2025-02-12

- Cleanup unused `.github` files

## [v1.2.2] - 2023-03-28

* Point to new API host for source data

## [v1.2.1] - 2023-03-21

* Bump dependencies

## [v1.2.0] - 2022-11-18

* Add support for viewing an airline's conditions of carriage in the "Decode IATA Airline Code" command
* Load data from Render rather than Heroku, to keep the extension going once Heroku drops their free tier
* Improve performance and avoid memory issues in the "Decode IATA Airport Code" command

## [v1.1.0] - 2022-06-14

* Display airline logos in the "Decode IATA Airline Code" command

## [v1.0.1] - 2022-05-15

* Bump minimist from 1.2.5 to 1.2.6 by @dependabot in https://github.com/timrogers/raycast-iata-code-decoder/pull/1
* Bump ansi-regex from 3.0.0 to 3.0.1 by @dependabot in https://github.com/timrogers/raycast-iata-code-decoder/pull/2
* Use pre-packaged Raycast GitHub action by @timrogers in https://github.com/timrogers/raycast-iata-code-decoder/pull/3

## [v1.0.0] - 2022-03-20

Initial release ❤️
