# Endurance Hunters for Raycast

Build a race plan you can paste into a training note. Each row shows the clock time to aim for at that distance, including a fractional finish. No GPS history or Strava connection is needed.

Run **Plan Race Splits and Stops** with a distance in kilometers and elapsed time.
For example, enter `2.5` and `12:30` to see a pace of 5:00/km and elapsed times
of 5:00, 10:00 and 12:30. Use a decimal point or comma, up to four fractional
digits and a distance of 0.0001–1000 km. Enter time as minutes and seconds or
hours, minutes and seconds. Each split is calculated from the original duration
at constant speed and rounded to the nearest second.

## Plan aid station stops

Enter `5/20` in the optional third field to pause for 20 seconds every 5 km.
Use whole kilometers and between 1 and 900 seconds. Stops count toward the
target time, including one before a partial last kilometer. There is no stop
at the finish. For a marathon in 3:30:00, eight stops leave 3:27:20 for running.
The table shows time from the start at arrival and departure for each marker.

For stops of different lengths, enter `2=15,7=45` to spend 15 seconds at km 2
and 45 seconds at km 7. Each station must be before the finish. For a 10 km
race in 51 minutes, arrive at km 7 at 35:15 and leave at 36:00.

**Copy Spreadsheet Rows in Seconds** copies tab-separated distance, arrival,
departure and stop duration. Time columns contain whole seconds so a 20-second
stop stays 20 seconds when pasted into a spreadsheet.
The command runs locally. **Copy Pace and Splits** copies the Markdown table.
Only **Open Endurance Hunters Tools** launches the browser. It opens
[the tools page](https://endurance-hunters.ru/en/tools) without passing inputs
or results. The extension does not save workouts or access a diary.

