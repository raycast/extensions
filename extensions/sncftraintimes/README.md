# SncfTrainTimes

Fetch train times for SNCF train lines.

As you may know, SNCF is not very trustable when it comes to train times. This tool will help you to know if your train is on time or not without using the SNCF Connect app.

<br/>

**Be aware that sometimes the API doesn't return a delay for a train, even if the SNCF Connect app does. I don't know why.**

<br/>

## Functionalities

- **Journeys**: add your usual journeys (departure and arrival stations), then add the return journey in one shortcut (⌘⇧R)
- **Home screen**: your followed trains on top, then each journey with its next departure and status
- **Trains screen**: the next trains of a journey, from now or from a chosen hour, with a status for each one
  - On time, delayed (+N min), cancelled, or "Scheduled" when SNCF gives no real-time data for that train
  - A route timeline with every stop, the scheduled and real times, and the changes
  - Line and train number, network, direction, delay cause, duration and CO₂
- **Followed trains**: follow the train you usually take (⌘F) and see its next run on the home screen
- **Menu bar**: the "Followed Trains" command shows your next followed train in the menu bar, for example "17:12 +8". Turn it on or off like any Raycast command.
- **Widget**: add the "Followed Trains" widget to Root Search to see each followed train in large type, with its route, its status and a ring in the status color (green on time, orange delayed, red cancelled). Narrow cards show one train per page. It refreshes when Root Search shows it.

## Requirements

- SCNF API key (https://www.digital.sncf.com/startup/api)
  - It's a 5 minutes process, you just need to give your email address and a name and you'll receive your API key just after

<br/>

Made by [Vasseur Pierre-Adrien](https://github.com/Pierrad)