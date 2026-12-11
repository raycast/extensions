# Better Stack

Check on your Better Stack monitors, incidents and heartbeats. This extension was previously called Better Uptime.

To use it, you'll need a team-based Incidents API token. In Better Stack, go to API tokens → Team-based tokens, select your team, and copy a token from the Incidents API tokens section.

Monitor Current Tab adds a monitor for the page open in your browser. It needs the [Raycast browser extension](https://www.raycast.com/browser-extension).

If your API token can access more than one team, set the Team ID preference (like `t123`) so Better Stack knows which team to use.

## Widgets

Add them with the Manage Widgets command in Raycast:

- **Status** shows whether everything is up, and names what's down.
- **Ongoing Incidents** lists unresolved incidents. You can acknowledge and resolve them from the widget.
- **On Call Now** shows who's on call for up to twelve schedules. The On-Call Schedule command lists them all.
- **Response Time** charts the last 24 hours for up to four monitors. Pick them in the widget's settings, or leave it empty to chart the first four monitors that are being checked, with any that are down first.
