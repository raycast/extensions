# Fuel Spain

Find and compare official fuel prices in Spain, estimate refueling savings, and monitor prices in widgets and the macOS menu bar.

## Setup

Enter your municipality and province in extension preferences using their official names (for example, Madrid / Madrid). Select a fuel type, search radius, and typical refueling volume. Optional coordinates use decimal points and a comma separator, such as `40.4168, -3.7038`. Coordinates override the estimated municipality center; they are not required. No account or API key is needed.

## Commands and widgets

- **Search Fuel Stations:** browse public-sale stations within the configured radius, filter by fuel, search by brand or address, sort by price or distance, inspect details, and open Apple Maps. Up to 200 matching stations are displayed.
- **Calculate Fuel Savings:** compare prices and estimate net savings after the extra driving cost. Enter the total additional driving distance, not the straight-line distance shown in the search results.
- **Fuel Price in Menu Bar:** display the lowest price and five cheapest stations for the configured fuel.
- **Fuel Price:** show the lowest price, brand, fuel type, and last fetch time.
- **Nearby Fuel:** show the three cheapest stations and their estimated distances.

Widgets and the menu bar use the fuel selected in extension preferences. Raycast schedules their refreshes every 30 minutes. Successful data downloads are cached for 15 minutes. If a download fails, a previous cache may be shown with a stale/offline indicator. On a first launch without connectivity, an error is shown instead.

## Data source and limitations

Source: Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO), [public fuel station dataset](https://datos.gob.es/es/catalogo/e05068001-instalaciones-de-suministro-de-combustibles-a-vehiculos-con-venta-publica), [Geoportal Gasolineras](https://geoportalgasolineras.es/geoportal-instalaciones/Inicio). The public catalog identifies the data license as [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fuel Spain is independent and is not endorsed by the ministry. Data is adapted by parsing, filtering, sorting, and calculating distances and estimated costs. The source timestamp and/or fetch time is displayed in the extension.

Reported prices and opening hours may differ from actual conditions; discounts are not included. Distances are straight-line estimates, not road distances. Without custom coordinates, the origin is the average position of the stations listed in the selected municipality, not your GPS location. Municipalities without listed stations may require coordinates and valid preference entries.

The extension downloads the nationwide station list from the ministry and filters it locally. It does not send configured coordinates to the ministry. Opening directions passes the selected station destination to Apple Maps. No analytics are included.

## Development

Run `npm install`, `npm run dev`, `npm run lint`, `npm run test`, and `npm run build`. The tests use fictional data. Keep `package-lock.json` with the source when submitting to Raycast Store.

Code license: MIT. The underlying government data retains its own license.
