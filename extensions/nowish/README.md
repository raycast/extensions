# Nowish for Raycast

Tell Nowish what you're doing now without opening its window. Start or switch an activity, stop timing, and see what is running.

## Commands

**Start Activity** shows what Nowish is timing, then the lines of your note and your recent activities, the same candidates as Nowish's own quick input. Type to filter or to write something new, add `#tags` as you like, and press Enter to start it. Starting an activity switches from the one that was running.

- Start straight from the Raycast root search with the optional argument: type Start Activity, press Tab, write `Write the report #writing` and press Enter.
- Press Cmd Shift S (Ctrl Shift S on Windows) on any row to stop timing.
- Opening the command never stops the timer by accident: Enter starts the first note line or recent activity, and Stop Timing is only the default action on the "Now" row.

**Stop Timing** stops the running activity and shows how long it ran.

## Use Start Activity as a fallback command

1. Open Raycast Settings, then Extensions.
2. Select Nowish, then Start Activity.
3. Turn on Fallback Command, or add it in the Fallback Commands list.

Text you type that matches no other command then arrives in Start Activity as the search text. Nothing starts until you press Enter.

## Requirements

- The Nowish app, installed on this computer. Download it for macOS or Windows from [nowish.day/download](https://nowish.day/download).
- A Nowish license. Nowish is a paid app with a one-time purchase and no free trial, and it needs a license key to start timing. Enter the key in Nowish, Settings, License.
- In Nowish, Settings, turn on **Raycast & command line**. If it is off, the extension says so and can open Nowish's settings for you.

## Preferences

**nowish-cli Path** is empty by default, and the extension uses the `nowish-cli` installed with Nowish. Set it only if you keep Nowish somewhere else.

## Privacy

The extension talks only to Nowish on this computer, through `nowish-cli`. It sends nothing over the network and keeps no data of its own.
