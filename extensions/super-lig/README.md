# Süper Lig for Raycast

Follow the Turkish Süper Lig without leaving Raycast: the league table, fixtures and results with live scores, every club's squad, and root-search widgets for your club's next match, the current round and the title race.

![League Table, Matchday and My Club widgets in root search](media/widgets-my-club.png)

![Fixtures & Results filtered to one club, opening at the current round](media/fixtures.png)

<details>
<summary>More widgets</summary>

![Matchday widget with kick-off times and full-time scores](media/widget-matchday.png)

![Next Match widget counting down to kick-off](media/widget-next-match.png)

![League Table, Matchday and My Club widgets before a favorite club is set](media/widgets.png)

</details>

## Commands

| Command | What it does |
| --- | --- |
| **Standings** | The league table with each club's record, European and relegation places, and past seasons back to 2006. |
| **Fixtures & Results** | The season round by round, opening at the current round. Filter by club; open a match for its goals, cards, stadium and the form of both sides. Live scores refresh every minute. |
| **Clubs** | Every club in the league, with its squad grouped by position, numbers, ages and nationalities. |

## Widgets

| Widget | Card | Refresh |
| --- | --- | --- |
| **Next Match** | A countdown to kick-off in the last 24 hours, then the live score and minute. Follows the club you choose, or the whole league. | Every minute while a match is on |
| **Matchday** | Every match of the current round: live ones first, then kick-off times, then full-time scores. | Every minute while a match is on |
| **League Table** | The top twelve, with your favorite club kept on the card wherever it stands. | Hourly |
| **My Club** | Your club's position, points, next opponent and last five results. | Hourly |
| **Title Race** | The points of the top four clubs, match by match, on one scale. | Hourly |

Set **Favorite Club** in the extension's settings for the League Table and My Club widgets, and the star in Standings. The list holds the 18 clubs of the current season, and is updated each summer after promotion and relegation.

## Data

Everything comes from ESPN's public site API (`site.api.espn.com`, league `tur.1`), which needs no key. ESPN doesn't publish round numbers, so the extension groups matches into rounds by date, and names rounds by their dates. Club names are shown with their Turkish spelling (ESPN writes *Besiktas*, *Fenerbahce*); a newly promoted club keeps ESPN's spelling until it's added to [`src/lib/clubs.ts`](src/lib/clubs.ts).

This extension isn't affiliated with the Turkish Football Federation, the Süper Lig or ESPN.

Inspired by [anhthang](https://github.com/anhthang)'s extensions for Europe's top five leagues.

## License

MIT
