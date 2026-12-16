# TimesheetMe for Raycast

Drive [TimesheetMe](https://timesheetme.com), the private AI timesheet that runs on your Mac, from Raycast: see
today's hours, pause or resume capture, focus on a project, log time and find your projects without opening the
window. Everything stays on your computer: the extension only talks to the TimesheetMe app running on it.

TimesheetMe is free forever for one customer. Pro is a paid plan for unlimited customers, invoices and
integrations: see [pricing](https://timesheetme.com/pricing/).

## Setup

1. Install TimesheetMe and open it.
2. In TimesheetMe, open **Integrations › Automation** and turn on **Allow local automation**.
3. Run any TimesheetMe command in Raycast.

Turning the switch on makes TimesheetMe write a connection file (`local-api.json`: a port and an access key that
changes at every launch) that the extension reads. Turning it off, or quitting TimesheetMe, removes it.

Mac App Store version: the file is inside the app's sandbox container, and macOS may ask once to let Raycast
read data from another app. Allow it.

## Commands

| Command | What it does |
|---|---|
| Today | Tracked and billable hours, earnings, capture state, current focus and the day's entries. Validate or mark entries as draft, add an entry, pause or resume capture, start or end a focus, close or reopen the day, open the day in TimesheetMe. |
| Toggle Capture | Pauses capture while it records, resumes it when paused; outside your work hours it records anyway until they start again. |
| Capture Outside Work Hours | Records now, in the evening or on a weekend, until your work hours start again. |
| Focus on Project | Sends every capture to one project for 30 minutes, 1, 2 or 4 hours, or until the end of your work day. With arguments, `Focus on Project` `acme` `2h` starts at once when one project matches. |
| Add Time Entry | Logs time no capture saw: a call, a meeting away from the computer, travel. Durations: `1h30`, `45m`, `1:15`, `2` (hours). |
| Search Projects & Customers | Hours this week and this month and the hourly rate of every project, grouped by customer; focus, log time or open the project in TimesheetMe. |

## Preferences

- **Connection File**: only if your TimesheetMe data lives in a custom folder; the Automation tab shows the path.
  When set, the extension uses only this file and reports an error if it can't read it.

## Troubleshooting

- *TimesheetMe is not reachable*: TimesheetMe is not running, or local automation is off. The **Open TimesheetMe**
  action opens the Automation tab.
- *TimesheetMe Pro feature*: syncing to Clockify, Harvest or Toggl and invoices need a Pro license, as in the app.
