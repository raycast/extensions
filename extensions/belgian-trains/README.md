# Belgian Trains

Plan train trips in Belgium: connections between two stations, station departures and your favorite routes, with delays, platform changes and cancellations.

This is an unofficial community extension. It is not affiliated with, or endorsed by, NMBS/SNCB or iRail.

## Commands

| Command                         | What it does                                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Next Trains                     | Select From and To, then see the next six connections with delays, platforms, cancellations and transfers |
| Show Liveboard                  | Search a station and see its departures                                                                   |
| Show Favorite Routes            | Add, open, reverse, reorder and remove saved routes                                                       |
| Show Next Departure in Menu Bar | Next departure of your top favorite route that is not canceled (off until you enable it)                  |

## Favorite Routes

**Add Route** saves a From and To without looking up trains. **Manage Routes** removes a route after a confirmation, with Undo in the message that follows. Press Return on a saved route to see its trains. The first route is the one shown in the menu bar.

## Preferences

- **Data Language** (English, Dutch, French or German): the language of station names and travel alerts. The interface is in English.
- **Default Home Station**: a station name such as `Antwerpen-Centraal`, or an iRail station ID. An unknown or ambiguous name is reported, never guessed.

## Data

All train data comes from the community-run [iRail API](https://docs.irail.be/) ([irail.be](https://irail.be/)). Station names and your search are sent to iRail to fetch results. Favorite routes stay in Raycast's local storage on your Mac.

The station list is cached for 24 hours. Requests are spaced out and rate limits from iRail are respected. Lists show scheduled times, with delays as red tags. No fares are shown, because iRail provides none.

Always check the official NMBS/SNCB information before you travel.
