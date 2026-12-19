# Clocky - Time Tracker

Clocky helps you keep track of your work hours in a simple and flexible way. Clock in, clock out, track breaks, and monitor your daily progress, weekly target and running overtime balance.

## Hands-free tracking

Run **Enable Automatic Tracking** once in Raycast, including if you previously used automatic tracking through **Status**. Keep Raycast running and leave [Background Refresh](https://developers.raycast.com/information/lifecycle/background-refresh) enabled for **Enable Automatic Tracking**. Clocky requests a refresh every minute. The actual interval can vary.

You can disable **Status** completely in Raycast Settings → Extensions → Clocky. No menu bar item is required. Automatic tracking is off until you opt in. Background runs are silent.

- Clocky checks for Mac activity on scheduled workdays between 07:00 and 19:00 local time. Change **Automatic Tracking Window** for a different daytime window. Vacation, sick days, public holidays and time off in lieu skip automatic starts.
- Two observed inputs at least 30 seconds apart within three minutes start work from the first observed input. The same rule resumes a break. A single input does not start a Session.
- After 10 idle minutes, Clocky records a break back to the last observed input. After 60 minutes away or at the end of the window, it ends the Session at the last confirmed activity. A longer lunch may therefore split the day into two Sessions. Continuous work past the daily target earns overtime. Once the target is met and the Session ends, further work requires a manual clock-in.
- **Clock Out** and **Stop for Today** prevent another automatic start until tomorrow. Use **Allow Automatic Tracking Today** to opt back in earlier. Manually started Sessions and manual breaks stay under your control. Editing an open Session or its breaks in **Adjust Entries** switches it to manual tracking.
- Clocky reads the local macOS idle counter. It does not record keys, screen contents or app names. Personal use during work hours can count as work, and meetings away from the keyboard can count as breaks. Use **Count Last Automatic Break as Work** in **Today** or **Status** to correct the last automatic break during an active Session. Earlier times can be corrected in **Adjust Entries**.

## Commands

### Enable Automatic Tracking

Starts automatic tracking across workdays. Running the command again reports the current state and respects **Stop for Today**. If **Today** reports **Check Background Refresh**, check that this command has Background Refresh enabled and run it again.

### Clock in

Starts tracking your work time and records your current session start.

### Clock out

Shows elapsed time, breaks and net work for the Session, then compares all of today’s work with your daily target. If you have enabled Overtime, it also shows the projected closing balance.

### Toggle Pause

Pauses or resumes your current session. Pause time is tracked automatically and subtracted from your worked hours.

### Today

Shows how many hours you've worked today, how much break time you've taken, and your current delta against today's target hours. Open the actions with ⌘K to stop automatic tracking for the day, resume it or disable it completely. Stopping or disabling ends an automatic Session at the last confirmed activity and leaves manual Sessions open.

### Week

Shows net work, the full weekly target and the difference earned so far. Future days only show their targets. For example, working nine hours on Monday with an eight-hour target gives you one extra hour even though you still have 31 hours left in a 40-hour week. The week covers Monday to Sunday independently of your overtime start date and any payouts.

### Overtime

Open **Overtime** and select **Set up Overtime**. Choose the first day you want counted and enter the balance you had **before** that day. Both settings can be edited later. The defaults are today and zero. Enter hours and minutes such as `12:30` or `-0:45`.

- Each day contributes net work minus its target. Work on unscheduled days counts in full. Sessions and breaks crossing midnight are split at local midnight.
- Extra time counts as you work. Today’s shortfall stays in **If done today** until midnight so a morning or lunch break does not consume your balance.
- Past scheduled days without work cost the full target. Check **Missing Work** to find them and use **Adjust Entries** to add forgotten Sessions. Changes to past work automatically update later balances.
- Use **Set Day Type** in Week, Today or Overtime to mark vacation, public holidays and sick days manually. Each removes the daily target. Recorded work still earns credit.
- **Time Off in Lieu** keeps the target and counts the shortfall immediately on that day. Six hours worked against an eight-hour target uses two hours. Avoid adding a separate deduction for those hours.
- **Record Payout or Correction** records a dated adjustment with an optional note. Enter a positive duration for a payout and a signed duration for a correction. Edit or delete it in **Payouts and Corrections**. These changes leave recorded work untouched.
- Select the balance and use **Copy Daily History for Spreadsheet** to copy tab-separated daily totals in seconds. The report includes the entire account period.

The balance is stored locally as an opening amount and dated adjustments. Clocky recalculates the rest from Sessions, Pauses and the work schedule. This is a personal time account with one hour credited per extra hour.

### Work Schedule

Select **Add Schedule**, choose **Effective From** and save. Each schedule applies until the next one begins. Add a new schedule for a change in working hours or region. Editing or deleting a past schedule recalculates the affected dates.

- Enable **Set hours for each weekday** to enter a Monday–Sunday plan. For example, enter `7:30` for Monday, `0:00` for Wednesday and `4:00` for Saturday. These targets replace the weekly preferences for the selected period. Leave the checkbox off to follow your weekly preferences.
- **German Holidays** defaults to **Off**. Choose nationwide holidays or a German state. Clocky calculates holidays offline using [feiertagejs](https://github.com/sfakir/feiertagejs). Only holidays on scheduled workdays remove hours from your target.
- Municipal exceptions require a manual day type. For example, mark 15 August as **Public Holiday** in Bavarian municipalities where it applies. Use **Regular Workday** to reinstate a scheduled target or **Clear Day Type** to return to the calendar. Manual entries take precedence. See the [Bundesbank holiday calendar](https://www.bundesbank.de/resource/blob/749314/edbf269e7e236ff9dcf3e95dab122a0b/472B63F073F071307366337C94F8C870/feiertage-in-deutschland-1-data.pdf) for regional exceptions.

### Reports

Switch between **Monthly** and **Yearly**. Use **⌘←** and **⌘→** to move between periods or open a month from the yearly list. Reports cover the selected period from the first recorded Session or overtime start, whichever comes first, through today at the latest.

**Show Summary** lists work, breaks, targets, absences and time off in lieu. Overtime starts at the configured account date. Opening and closing balances include carryover. Payouts and corrections appear separately from work. **Copy Daily Report for Spreadsheet** copies a tab-separated breakdown in seconds.

### Backup and Restore

- **Create Backup** writes an unencrypted JSON file to a folder you choose. Store it privately. It includes Sessions, Pauses, manual day types, schedule history, holiday regions and the overtime account. An ongoing Session and Pause end in the file only. Stale automatic work is capped at the last observed activity.
- **Restore Backup** validates and previews the selected file. Clock out before restoring. After confirmation, Clocky makes a recovery copy and replaces all tracked data. It switches to the replacement only when all records have been written.
- **Recovery Copies** opens the local folder containing pre-restore snapshots. If damaged local records prevent a regular snapshot, a file marked `damaged` preserves their raw values for manual recovery.
- Raycast preferences, reminder state and menu bar settings are device-specific. A restored base schedule stays in effect until the local weekly preferences change.

### Status

An optional menu bar command, disabled by default on new installations. When enabled it shows only an icon for working, paused or off. Open the menu to see daily totals, your overtime balance and manual reminders. Choose **Time Worked Today** or **Overtime Balance** in **Menu Bar Display** to show a figure next to the icon. Without an overtime account the balance option shows just the icon.

### Adjust Entries

Lets you add, edit, or delete sessions and pauses to keep your time records accurate — useful for correcting a forgotten clock-out or backfilling a session you forgot to start.

## Preferences

| Preference | Default | Description |
| --- | --- | --- |
| Weekly Target Hours | `40` | Your planned working hours per week. Used to calculate your daily and weekly time balance. |
| Work Days per Week | `5` | The first 1–7 days starting on Monday. Clocky splits weekly hours evenly across them. |
| Automatic Tracking Window | `07:00-19:00` | Local start and end times on the same day. Used only when automatic tracking is enabled. |
| Menu Bar Display | `Icon Only` | Choose an icon, time worked today or your overtime balance. Applies only to **Status**. |
| Forgot Clock Out After (minutes) | `15` | How long your computer must have been asleep before **Status** suggests you forgot to clock out. |
| Forgot Clock In After (minutes) | `30` | How long you can be awake without an active session before **Status** suggests you forgot to clock in. |

Clocky uses the first known schedule for earlier dates. Later preference changes apply from the local day when Clocky first reads them. Earlier targets stay unchanged. Both `37.5` and `37,5` are valid weekly targets.
