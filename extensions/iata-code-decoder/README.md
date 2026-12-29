# IATA Code Decoder

This Raycast extension decodes IATA codes for airports and airlines, allowing you to work out what a given code refers to.

So, for example, you might:

- enter "SFO" into the "Decode IATA Airport Code" command and be told that it refers to San Francisco International Airport

## Airports

The "Decode IATA Airport Code" command works offline from a bundled airport list. No API key or account is required. Besides IATA codes, it searches airport names, cities, countries, ICAO codes, and alternate names:

- `LHR` → London Heathrow Airport.
- `John F. Kennedy` → JFK first.
- `Frankfurt Main` → FRA.
- `Munchen` or `München` → Munich Airport (MUC), using its alternate names.
- `Paris` → CDG and Orly before smaller airports in other towns called Paris.
- `Kobenhavn` or `Lodz` → Copenhagen (CPH) or Łódź (LCJ).

Search ignores case, accents, and punctuation, and matches letters such as ø, æ, ł, and ß by their plain spelling. Multiple words must all match, in any order.

Exact IATA codes, IATA prefixes, and exact ICAO codes rank first. Next come whole words anywhere in the airport name or at the start of the city, then partial words in those positions. Matches later in the city rank lower. Within each group, larger airports come first. Closed and under-construction airports are tagged and listed after open airports in the same group. An empty search lists every airport alphabetically by IATA code, loading more rows as you scroll.

**Enter** copies the selected IATA code. The action panel also offers **Copy Name to Clipboard** (⌘C), **Copy Airport Details** (⌘⇧C), **Open in Google Maps**, and **View on OurAirports**. Only the two browser actions require a network connection.

### Airport data

The bundled snapshot was downloaded on **2026-11-17** from the [OurAirports open-data repository](https://github.com/davidmegginson/ourairports-data). The data is not updated automatically; newer OurAirports changes appear only when the extension ships a new snapshot.

OurAirports is community-maintained, not an official IATA registry; completeness and accuracy are not guaranteed. Its data is [released to the public domain](https://ourairports.com/data/), without a guarantee of accuracy or fitness for use. Not affiliated with OurAirports or IATA.

## Airlines

The "Decode IATA Airline Code" command also works offline. It searches airline IATA codes, names, ICAO codes, callsigns, and countries:

- `LH` → Lufthansa first, then other holders of the code such as Lufthansa Cargo.
- `JetBlue` → B6.
- `DLH` → LH, via the ICAO code.
- `Speedbird` → BA, via the callsign.

Several airlines can share an IATA code. Active airlines rank before defunct ones, which are labeled; among equally relevant matches, better-known airlines rank first.

**Enter** copies the selected IATA code. The action panel also offers **Copy Name to Clipboard** (⌘C), **Copy Airline Details** (⌘⇧C), **Open Website**, and **View on Wikidata**. Only the two browser actions require a network connection.

### Airline data

The bundled snapshot contains **2,789 airline records**, downloaded on **2026-12-23**, from [Wikidata](https://www.wikidata.org/wiki/Property:P229): every item with a current two-character IATA airline designator and an English name. Defunct airlines are included when Wikidata records a dissolution date.

Wikidata is community-maintained, not an official IATA registry; completeness and accuracy are not guaranteed. Its data is available under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Not affiliated with Wikidata or IATA.

## Acknowledgements

Thanks to [OurAirports](https://ourairports.com) for the airport data and to [Wikidata](https://www.wikidata.org) for the airline data.

Thanks to [Made by Made](https://madexmade.com/) for the plane image in the icon, available from [NounProject.com](https://thenounproject.com/icon/plane-1244904/).
