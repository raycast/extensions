# Zerômetro for Raycast

Start and stop your [Zerômetro](https://github.com/ArthurResendeC/Zerometro) play sessions without
opening the site, with the running timer in the menu bar. Add games from IGDB, browse your library
and see when you'll finish your backlog, all from the keyboard.

Zerômetro is self-hosted: you need your own instance (or an account on a friend's), since the
extension talks to its API.

## Commands

| Command              | What it does                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Start Session**    | Pick a game from your library and start the timer. Playing, Endless, Backlog and Paused come first. If another game is running, it asks first. ⌘K has **Log Session** to add a session by hand.      |
| **Stop Session**     | Stop the timer without opening anything. A HUD shows what was logged, today's total and your streak.                                               |
| **Current Session**  | The timer in the menu bar: the game and how long it's been running, updated every minute, with Stop Session and Switch Game.                        |
| **Add Game**         | Search IGDB and add a game to your library. Enter adds it to the Backlog, ⌘↵ starts playing right away and ⌘S picks another status.                |
| **Search Library**   | Your games by status, with a detail panel: time played, progress, time to beat, achievements and where you left off. Change status, mark as finished, log a session by hand (⌘K). |
| **Forecast Backlog** | When you'll finish what you're playing and your backlog, at your pace over the last 8 weeks, with an optimistic–pessimistic range.                  |

In any list, ⌘R syncs the selected game with Steam (hours and achievements).

## Setup

The first time you open a command, Raycast asks for the extension preferences:

- **Server URL**: your instance's address, exactly as its `PUBLIC_URL` (for example
  `https://zerometro.example.com`), without `/api` at the end.
- **Admin Token** (optional): leave it empty. Only the instance admin may fill it with the
  `ZEROMETRO_TOKEN`, to sign in without the browser.

With the token empty, the first command opens your browser on Zerômetro's approval page. Sign in
with your @handle and password and approve: the browser sends you back to Raycast. The tokens are
kept in Raycast's secure storage and renew on their own. To sign out, go to Settings → Extensions
→ Zerômetro → Logout.

The menu bar command runs in the background and doesn't open the browser: if you aren't signed
in, it shows **Sign in to Zerômetro…**.

## Troubleshooting

| Message                                               | What to do                                                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Token rejected: check the extension preferences**   | The Admin Token doesn't match the server's `ZEROMETRO_TOKEN`. Fix it, or clear it to sign in with your profile. |
| **Signing in to Zerômetro failed**                    | The Server URL must be the server's `PUBLIC_URL`, with `https://` and nothing at the end.                       |
| **Sign in to Zerômetro to continue**                  | Your session ended (password changed, signed out of other devices). Open any command to sign in again.         |
| **Couldn't reach Zerômetro**                          | The address is wrong or the site is down. Check it by opening the address in your browser.                      |

## Development

The extension is a standalone npm package inside the Zerômetro repository. Setup, checks and how
the sign-in works are documented (in Portuguese) in [docs/raycast.md](https://github.com/ArthurResendeC/Zerometro/blob/main/docs/raycast.md).

```sh
npm install --include=dev
npm run dev         # installs it in Raycast and reloads on changes
npm run lint        # ray lint: ESLint, Prettier and package.json
npm run typecheck
npm run build
```
