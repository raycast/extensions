# Nova Poshta

Track parcels delivered by Nova Poshta, a Ukrainian delivery company. 

> This is an unofficial, community-built extension. It is not affiliated with, endorsed by, or supported by Nova Poshta.

## Setup

1. Sign in to the [business cabinet](https://new.novaposhta.ua).
2. Open Settings, then Security, and create an API key.
3. Paste the key into the extension preferences.

## Features

- **My Parcels** lists incoming and outgoing parcels grouped by status. Choose Archive in the list menu to see parcels of the last 180 days that moved to the archive.
- **Parcel details** show the status, delivery point with opening hours, sender, recipient, delivery cost, and route.
- **Active Parcels** widget shows parcels on the way at the top of Root Search. Add it with Manage Widgets.

The interface is in English. Parcel descriptions, addresses, and route events are shown as Nova Poshta returns them, mostly in Ukrainian.

## Privacy

Requests go directly from your computer to the Nova Poshta API. Parcel data, including names, phone numbers, and addresses, is cached locally by Raycast so the list opens instantly. The widget can hide parcel names.

## Limitations

Some features rely on API methods that Nova Poshta does not document, so they may stop working without notice. These methods were identified with the help of [homeassistant-nova-poshta](https://github.com/krasnoukhov/homeassistant-nova-poshta) and [novaposhta-py](https://github.com/Knobee/novaposhta-py).

## License

The MIT license covers the code. The Nova Poshta name, logo, and delivery point illustrations belong to Nova Poshta.
