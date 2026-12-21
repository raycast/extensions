# Sports Tracker for Raycast

Follow teams, check scores and track fantasy leagues in Raycast, with root-search widgets and a menu bar command.

## Commands

| Command                | What it does                                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **My Teams**           | Record, standing, and the live, just-finished or next game for each team you follow. Reorder with ⌘⌥↑/↓.                                 |
| **Find Teams**         | Search teams by league and follow them.                                                                                                  |
| **Scoreboard**         | Live, upcoming and final games for any league. Press Enter for the box score. Use ⌘[ / ⌘] to change the day. Followed teams are starred. |
| **Fantasy Leagues**    | Your matchup score and record for each league; open one for all matchups and standings, or a matchup for player-by-player scores.        |
| **Add Fantasy League** | Connect a Sleeper, ESPN, Yahoo or Fleaflicker league.                                                                                    |
| **Sports Menu Bar**    | Menu bar command that refreshes every 5 minutes. Its title shows a live game first, then your fantasy matchup, then your next game.      |

## Widgets

Add these to the top of Raycast's root search from **Manage Widgets**. Each refreshes every 5 minutes while Raycast is hidden.

| Widget                 | What it shows                                                                                                                                                                                                                                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **My Teams & Fantasy** | One tile per followed team (live score, recent final or next game, and record), plus a tile with your score in each fantasy league that's in season. Live games come first, and a final score stays up for about three hours. Select a fantasy tile to see each player's score. The fantasy tiles can be turned off in Widget Settings. |
| **Fantasy Matchups**   | Your score against your opponent in each league that's in season, green when you're ahead and red when you're behind. Select one to see each player's score.                                                                                                                                                                            |
| **League Scores**      | Current games for one league: live games first, then teams you follow, then the latest finals. Select a game for its box score. Pick the league in Widget Settings.                                                                                                                                                                     |

Leagues before their draft or after their season ends are hidden from the widgets and the menu bar. They still appear in **Fantasy Leagues**, tagged Offseason.

## Data sources

| Source        | Covers                                                                                                                                     | Setup                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| ESPN site API | NFL, NBA, MLB, NHL, WNBA, NCAA football and basketball, MLS, NWSL, Premier League, La Liga, Bundesliga, Serie A, Ligue 1, Champions League | None                                                                                  |
| Sleeper       | Football and basketball fantasy                                                                                                            | Your username                                                                         |
| ESPN Fantasy  | Football, basketball, baseball, hockey                                                                                                     | League ID. Private leagues also need the `espn_s2` and `SWID` cookies in preferences. |
| Fleaflicker   | Football, basketball, baseball, hockey                                                                                                     | League ID or account email                                                            |
| Yahoo Fantasy | Football, basketball, baseball, hockey                                                                                                     | Your own Yahoo app (see below)                                                        |

The ESPN site API is public but undocumented, so ESPN can change it without notice.

### Yahoo setup

1. Create an app at <https://developer.yahoo.com/apps/create/> with **Fantasy Sports → Read** permission.
2. Set the redirect URI to `https://raycast.com/redirect?packageName=Extension`.
3. Paste the Client ID and Client Secret into the extension preferences.
4. Run **Add Fantasy League**, choose Yahoo, and sign in when your browser opens.

### Private ESPN leagues

Log in at fantasy.espn.com, open your browser's developer tools, and copy the `espn_s2` and `SWID` cookies into the extension preferences. When `SWID` is set, your team is detected automatically. For other providers, use **Set as My Team** in a league's standings.
