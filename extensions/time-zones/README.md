# Time Zones

See the current time in several time zones at a glance, right in Raycast's Root Search.

- **World Clocks** widget: one row per Clock with its label, whether it's today, tomorrow or yesterday there, and the local time.
- **Manage Clocks** command: add, rename, reorder and remove Clocks, with each Clock's current time. Type a city that isn't one of your Clocks to add it.

Times follow each place's daylight saving rules, and the time format follows your Mac unless you choose 12-hour or 24-hour in the extension's settings.

## Development

```sh
npm install
npm run dev              # load the extension into Raycast
npm test                 # unit tests for the time logic and city search
npm run generate-cities  # refresh src/data/cities.json from GeoNames
```

## Credits

City data from [GeoNames](https://www.geonames.org/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
