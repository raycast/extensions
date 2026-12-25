<div align="center">
<img src="./assets/Sportssync.png" width="175" alt="App Icon">

  <h1>Sportssync</h1>
  <p>An All-in-One Sports Extension for Raycast</p>

</div>

<div align="center">

<a title="Install sportssync Raycast Extension" href="https://www.raycast.com/daniyal_master/sportssync"><img src="https://www.raycast.com/daniyal_master/sportssync/install_button@2x.png?v=1.1" height="64" style="height: 64px;" alt=""></a>

</div>

<br>
<br>

<img src="./assets/Sportssync-1.webp" width="100%" alt="Sportssync"/><br/>

Sportssync is a raycast extension to view live scores, standings, injuries, transactions, and articles across your favorite sports leagues directly in Raycast.

## Commands:

| **Command**                 | **Description**                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Scores and Schedule**     | Dynamically view live scores, game times, and completed scores (updates dynamically based on the game state).                                                                                                      |
| **Standings Command**       | View team standings and in-depth stats (differs based on the league).                                                                                                                                              |
| **Tracker Command**         | View articles, injuries, and transactions (differs based on the league).                                                                                                                                           |
| **Favorite Team Dashboard** | One command to view completed games, scheduled games, team information, team standings position, injuries, and transactions (differs based on league, also requires a favorite league, sport, and team for setup). |
| **Live Scores Menubar**     | View Live Scores, Game Times, and Completed Scores directly from your menubar. (Requires a favorite league and sport for setup)                                                                                    |
| **My Teams**                | Record, standing, and the live, just-finished or next game for each team you follow.                                                                                                                               |
| **Find Teams**              | Search teams by league and follow as many as you like.                                                                                                                                                             |
| **Fantasy Leagues**         | Your matchup score and record for each league. Open one for all matchups and standings, or a matchup for player-by-player scores.                                                                                  |
| **Add Fantasy League**      | Connect a Sleeper, ESPN, Yahoo or Fleaflicker league.                                                                                                                                                              |

## Widgets:

Add these to the top of Raycast's root search from **Manage Widgets**. They use the teams you follow in **Find Teams**, not the Favorite Team preference.

| **Widget**             | **Description**                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| **My Teams & Fantasy** | A tile for each followed team, plus your score in each fantasy league that's in season.        |
| **Fantasy Matchups**   | Your score against your opponent in each league that's in season.                              |
| **League Scores**      | Current games for one league: live games first, then teams you follow, then the latest finals. |

## Supported Leagues:

_Leagues that are fully supported include the following: a scores and schedule, standings, and tracker command_

- NHL (Fully supported)
- NBA (Fully Supported)
- WNBA (Fully Supported)
- Men's College Basketball (Only scores and news)
- Women's College Basketball (Only scores and news)
- NFL (Fully Supported)
- College Football (Men's) - (Only scores and news)
- MLB (Fully Supported)
- F1 (Only scores, standings and news)
- EPL (English Premier League) - (Only scores, standings and news)
- UEFA (Champions League) - (Only scores, standings and news)
- SLL (LALIGA) - (Only scores, standings and news)
- GER (German Bundesliga) - (Only scores, standings and news)
- ITA (Italian Serie A) - (Only scores, standings and news)
- FRA (Ligue 1), MLS and NWSL - (Only scores)

## Preferences

The Favorite Team Dashboard and Live Scores Menubar commands use these preferences. They start on the NHL's Anaheim Ducks, so change them in the extension's settings before using those commands. Nothing else needs them, including fantasy leagues and widgets:

- Favorite Sport
- Favorite League
- Favorite Team

**You must select a league within the sport you choose, and a team within that league, or you will encounter errors.**

- **Note: F1 does not support the favorite team dashboard command, but is still available in the preferences for use in the live scores menubar command**

## Fantasy Leagues

| **Provider**  | **Sports**                             | **Setup**                                                                             |
| ------------- | -------------------------------------- | ------------------------------------------------------------------------------------- |
| Sleeper       | Football, basketball                   | Your username                                                                         |
| ESPN Fantasy  | Football, basketball, baseball, hockey | League ID. Private leagues also need the `espn_s2` and `SWID` cookies in preferences. |
| Fleaflicker   | Football, basketball, baseball, hockey | League ID or account email                                                            |
| Yahoo Fantasy | Football, basketball, baseball, hockey | Your own Yahoo app (see below)                                                        |

### Yahoo setup

1. Create an app at <https://developer.yahoo.com/apps/create/> with **Fantasy Sports → Read** permission.
2. Set the redirect URI to `https://raycast.com/redirect?packageName=Extension`.
3. Paste the Client ID and Client Secret into the extension preferences.
4. Run **Add Fantasy League**, choose Yahoo, and sign in when your browser opens.

### Private ESPN leagues

Log in at fantasy.espn.com, open your browser's developer tools, and copy the `espn_s2` and `SWID` cookies into the extension preferences. When `SWID` is set, your team is detected automatically. For other providers, use **Set as My Team** in a league's standings.

## Contributions

Any contributions and feedback is welcome! Feel free to open issues or submit pull requests.

## License

This project is licensed under the GPLv3 License.
