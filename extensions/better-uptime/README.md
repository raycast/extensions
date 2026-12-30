# Better Stack

Check on your Better Stack monitors, incidents and heartbeats. This extension was previously called Better Uptime.

To use it, you'll need a team-based Incidents API token. In Better Stack, go to API tokens → Team-based tokens, select your team, and copy a token from the Incidents API tokens section.

Monitor Current Tab adds a monitor for the page open in your browser. It needs the [Raycast browser extension](https://www.raycast.com/browser-extension).

If your API token can access more than one team, use the Switch Team command to choose one team or all teams. The choice applies to every command, widget and AI tool, and widgets follow on their next refresh. With all teams shown, monitors, heartbeats, incidents and on-call rows say which team they belong to. Listing teams needs a global API token; you can also set the Team ID preference (like `t123`) instead, and a team picked with Switch Team takes priority over it.

## Raycast AI

Mention Better Stack in Raycast AI to ask about monitors, heartbeats, incidents and who's on call. It can also acknowledge or resolve an incident and create a monitor. For those three, Raycast shows what it's about to do and waits for you to confirm.

## Widgets

Add them with the Manage Widgets command in Raycast:

- **Status** shows whether everything is up, and names what's down.
- **Ongoing Incidents** lists unresolved incidents. You can acknowledge and resolve them from the widget.
- **On Call Now** lists who's on call now and who's up next, up to three rows per team. The icon on the left says when: a green person is on call now, an arrow is up next and a clock is later. The next person's row says when they take over, like "Mon 8am". Hover the calendar icon on a row for the full times and the schedule. For anything further out, open the On-Call Schedule command or ask Raycast AI. When your token covers several teams, rows are grouped by team and each one ends with the team's logo; hover it for the team's name.
- **Response Time** charts the last 24 hours for up to four monitors. Pick them in the widget's settings, or leave it empty to chart the first four monitors that are being checked, with any that are down first.
