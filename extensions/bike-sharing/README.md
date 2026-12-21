# Bike Sharing

See live bikes, e-bikes and free docks at bike-share stations in more than 700 cities, with data from [CityBikes](https://citybik.es).

## Features

- Regular bikes, electric bikes and empty docks for each station, in real time
- A ring for each station that fills with its available bikes
- A detail panel with a map, the occupancy, the distance and the age of the data
- **Favorite groups** for each network, for example "Home" and "Work"
- Order by name, distance, bikes or empty docks
- Custom station names
- Two widgets and a menu bar command for your favorite stations
- More than 700 bike-share networks from CityBikes

## Choose a Network

1. Open **Search Stations**.
2. Press ↵ on **Choose Your City**.
3. Search by city, network or country, and press ↵.

To change the network later, use **Change Network…** (⇧⌘N).

## Station List

| Action                                     | Shortcut |
| ------------------------------------------ | -------- |
| Open in Apple Maps                         | ↵        |
| Open in Google Maps                        | ⌘↵       |
| Add to a favorite group, or remove from it | ⌘F       |
| Show or hide the detail panel              | ⇧⌘D      |
| Use your current location                  | ⌘L       |
| Change the network                         | ⇧⌘N      |

The other actions are in the action panel (⌘K).

- A favorite station shows in its groups, and not again under **Stations**.
- Offline stations outside favorite groups are hidden. **Show Offline Stations** shows them. Favorite groups always show their stations, also when they are offline. A station is offline when its network reports it as offline, closed or not renting.
- Some networks do not report docks (for example dockless bikes). For these networks the list shows no dock column and no occupancy.
- Custom names show as the title, with the original name next to them.

## Location

Choose **Distance** in the order menu, or use **Use Current Location** (⌘L). The extension gets your location with [CoreLocationCLI](https://github.com/fulldecent/corelocationcli). The extension does not install it. Install it with Homebrew:

```bash
brew install --cask corelocationcli
```

On the first run, macOS can ask you to allow CoreLocationCLI in **System Settings > Privacy & Security**. Wi-Fi and Location Services must be on.

You can also type the coordinates with **Set Location Manually…**. The location stays on your Mac.

The distance is a straight line, not a route.

## Widgets

Add the widgets with the Raycast command **Manage Widgets**. They need Raycast 2.16 or later.

- **Favorite Stations**: a row for each station, with its regular bikes, electric bikes and empty docks.
- **Available Bikes**: a ring for each station. The number is the available bikes.

Both widgets use the network, the favorite groups and the custom names that you set in **Search Stations**.

- By default they show the first group that has stations. To show a different group, type its name in the widget setting **Favorite Group** (Configure Widget).
- Click a station to open it in Apple Maps. ↵ opens Search Stations when the card shows more than one station.
- Raycast reloads the widgets when the card shows, and every 5 minutes while Raycast is hidden. The widgets and the menu bar reuse downloaded stations for one minute. Without a connection they keep the last stations for up to 30 minutes and show that they are not updated.

## Menu Bar

**Favorite Bikes in Menu Bar** shows the number of available bikes in a favorite group. Its menu lists the stations. It updates every 5 minutes. Without a connection it keeps the last data and says that it could not update.

## Preferences

- **Distance Units**: kilometers or miles.

## External Services

- **[CityBikes](https://citybik.es)** gives the networks and stations. The detail panel links to it.
- **Esri** gives the map image in the detail panel (sources: Esri, HERE, Garmin, USGS, © OpenStreetMap contributors and the GIS User Community). It receives the coordinates of the station, not your location.

## API Endpoints

This extension uses the publicly-accessible CityBikes API:

- Networks list: `https://api.citybik.es/v2/networks`
- Network stations: `https://api.citybik.es/v2/networks/{networkId}`

## Notes

Bike Sharing is an independent extension. No bike-sharing operator, CityBikes or Esri made it or supports it. Station data can be late or wrong; check the station before you depend on it.

Early versions of this extension reused parts of [Check Citi Bike Availability](https://www.raycast.com/kcole93/check-citi-bike-availability) by kcole93. Thank you.
