<p align="center">
  <img src="./assets/logo.png" height="128">
  <h1 align="center">Coffee Extension</h1>
</p>

**Coffee** is a Raycast extension designed to manage the caffeination of your computer. Whether you want to keep your computer awake for a specific period, while a particular app is running, or on a schedule, Coffee has you covered.

## Installation 🛠️

To install the Coffee extension, follow these steps:

1. Open Raycast.
2. Search for "Store" and navigate to the Raycast Store.
3. Search for "Coffee" and click "Install."

## Usage 🚀

Once installed, simply trigger the Raycast command palette and search for the desired caffeination command.

<p align="center">
  <img src="./metadata/coffee-1.png" alt="Raycast Command Palette with Coffee Commands">
</p>

## Features ✨

### 1. **Caffeinate/Decaffeinate**

Keep your computer awake indefinitely or stop Coffee’s own caffeination. Other applications’ sleep prevention remains untouched.

### 2. **Toggle Caffeination**

Start or stop Coffee’s own caffeination.

### 3. **Caffeinate For**

Caffeinate your computer for a specified amount of time. Hours, minutes, and seconds must be non-negative whole numbers with a total greater than zero. Invalid durations leave an existing session running.

<p align="center">
  <img src="./metadata/coffee-2.png" alt="Caffeinate For Command">
</p>

### 4. **Caffeinate While**

Keep your computer awake as long as a specific app is running.

<p align="center">
  <img src="./metadata/coffee-3.png" alt="Caffeinate While Command">
</p>

### 5. **Schedule Caffeination**

Set up a custom caffeination schedule using natural language.  
Examples:

> ⏳ Schedule for everyday except Tuesday from 13:00 to 20:00  
> ⏳ Schedule for Monday and Thursday from 09:00 to 14:00  
> ⏳ Schedule from 10:00 to 16:30 (adds schedule for all days)  
> ⏳ Saturday and Sunday from 20:00 to 23:30

Supported Actions:

- Add a Schedule
- Pause/Resume Schedule
- Delete a Schedule

> 📋 **Note:** If you pause a schedule, you must manually resume it for it to work the next week or any future instances.

<p align="center">
  <img src="./metadata/coffee-4.png" alt="Schedule Caffeination Command">
</p>

### 6. **Caffeination Status**

Get the current state of caffeination.

### 7. **Caffeinate Status Menu Bar**

Get the status of current caffeination in your menu bar.

Open **Options for Future Sessions** above the durations and click a row to toggle **Prevent Display Sleep**, **Allow Screen Saver**, **Allow Display Sleep When Locked**, **Prevent System Sleep**, or **Prevent Disk Sleep**. Your choices apply the next time Coffee starts a session, from the menu, a command, or a schedule; they never change a running session. The menu uses your Raycast settings until you override an option. Toggle it back to its value in Raycast Settings to follow that setting again.

**Allow Screen Saver** and **Allow Display Sleep When Locked** are available only when **Prevent Display Sleep** is on. The menu bar and its sleep toggles are macOS-only. On Windows, use Raycast Settings to change display and system sleep.

On macOS, Coffee distinguishes its own session from **External caffeination** started by another application or a terminal. The menu's **External caffeination** row shows how many external processes are running (or **None**) and opens [Show Sleep Blockers](#11-show-sleep-blockers), and external activity keeps the icon visible when **Hide the icon** is enabled. **Stop Coffee Caffeination** is only available while Coffee's own session is running, and only a Coffee-managed session selects a Coffee action or shows its countdown. Starting, replacing, toggling, or stopping Coffee leaves external processes running.

The menu keeps the same rows while it refreshes, so it opens with the last known state and updates in place once the current process scan completes.

Coffee saves its process ID and creation time, so it can recognize a surviving session after Raycast restarts. A session started by an earlier version of Coffee has no ownership record. If exactly one process matches how earlier versions launched `caffeinate` and it was already running before this version first ran, the menu offers **Stop Likely Coffee Session…** in place of the external row. A terminal or another app could have launched `caffeinate` the same way, so Coffee asks for confirmation before stopping it, and never adopts it or stops it on its own; Decaffeinate leaves it running. If no Coffee-managed session is running, stopping it follows the same schedule rules as Decaffeinate: a running schedule blocks the stop, or is paused when **Decaffeinate pauses running schedules** is enabled. Anything else is treated as external and must expire, be stopped through its original caller, or be stopped by you in [Show Sleep Blockers](#11-show-sleep-blockers).

On Windows, Coffee tracks its own keep-awake worker. External sleep prevention is not monitored. A session surviving an update remains controllable, but its description may be omitted until the next session if it was saved by an older version.

### 8. **Auto-Caffeinate on Launch**

Optionally have Coffee start caffeinating your computer (indefinitely) automatically whenever Raycast launches. Enable the **Start caffeination when Raycast starts** toggle under the **Launch** section in the extension's preferences.

> **Requirements:** Either the _Caffeinate Status_ command (15 s background interval) or the _Caffeinate Status Menu Bar_ command (1 m background interval) must be enabled in Raycast — the auto-start feature piggybacks on these background ticks.

**How session detection works:** Coffee tracks the Raycast process PID. A new PID means Raycast actually relaunched, so Coffee starts automatically if it has no surviving session. External caffeination does not suppress an enabled launch session. Putting the computer to sleep and waking it does **not** trigger a re-caffeination, because the PID stays the same — your manual decaffeination is honoured until you truly restart Raycast.

### 9. **Allow Screen Saver**

On macOS, **Prevent display sleep** also stops the screen saver, because by default macOS doesn't start it while any app keeps the display awake. Enable **Allow screen saver** to keep the display awake and still start the screen saver after the delay set in **System Settings > Lock Screen > Start Screen Saver when inactive**. The display stays on while the screen saver runs, and your Mac locks as usual if it requires a password after the screen saver begins.

Coffee follows macOS's default rules. It uses the same delay, including **Never**, and doesn't start the screen saver while another app keeps the display awake (for example during video playback or a call), while the screen is locked, while no display is on, or while another user is using the Mac. Like macOS, it then waits a full delay before trying again. Coffee rereads the delay about once a minute, so a change can take a minute or so to apply. A small `sh` process, whose command line includes `coffee-screen-saver`, runs alongside Coffee's session and exits when the session ends. The preference applies to sessions started after you change it and is not supported on Windows.

### 10. **Caffeination Status Widget**

See the current caffeination at the top of Root Search. The widget requires Raycast 2.16 or later. To add it, run **Manage Widgets** in Raycast and choose **Caffeination Status**.

The card shows one of three states:

- **Caffeinated**: Coffee's own session is running. The second line says how long it lasts: **Indefinitely**, **Until 5:00 PM**, or **While Xcode is running**. If external processes are running too, it adds their count, such as **· 1 external**.
- **External Caffeination**: only `caffeinate` processes that Coffee didn't start are running, with their count. As in the menu bar, this is macOS only, and it doesn't cover apps that keep the Mac awake in other ways, such as a video call or a media player.
- **Decaffeinated**: Coffee found nothing that keeps your computer awake.

In **Manage Widgets**, the **Style** setting selects how the card is drawn. **Status**, the default, shows text only. **Timer** adds a live countdown with a progress bar for a session with a time limit, and counts up for a session without one.

Press Enter or click the card to start or stop Coffee's caffeination. It follows the same schedule rules as Decaffeinate, and Raycast stays open so the card shows the result. The card's action panel also has **Caffeinate for** with the menu bar's durations, **Caffeinate Until…**, **Schedule Caffeination**, and, on macOS, **Show Sleep Blockers**.

The card refreshes when it's shown, every 5 seconds while it's visible, and about once a minute while Raycast is hidden. After you start or stop Coffee from a command or the menu bar, the card can therefore take a few seconds to follow. The widget only shows the status and runs the actions you choose: schedules and **Start caffeination when Raycast starts** still need the _Caffeinate Status_ or _Caffeinate Status Menu Bar_ command.

### 11. **Show Sleep Blockers**

See which processes keep your Mac or its display awake, and why, and stop the ones you don't want. macOS only.

Coffee reads the power assertions that macOS reports through `pmset -g assertions`, which needs no extra permissions. The list therefore also covers what the menu bar's **External caffeination** count leaves out: that count includes only `caffeinate` processes, while the list includes every app or service that blocks sleep, such as a video call, a media player, or Handoff.

- **Keeping Your Mac Awake** lists what blocks sleep. A `caffeinate` process is named after whatever started it, such as your terminal app, a script's runner, or a command run as `caffeinate make`. A system service that holds sleep off for an app, as `coreaudiod` does during playback, is listed under that app. Coffee's own session is labeled **Coffee**.
- **macOS** lists activity that's normal while you use your Mac: `powerd`, `WindowServer`, and Raycast's own window.

The details show whether the system or the display is kept awake, the reason the process gave, how long it has been held and when it expires, and, for `caffeinate`, its command and the chain of processes that started it. If the process that started `caffeinate` has already exited, macOS no longer records it, so Coffee shows the command and PID and says that the origin is unknown.

The list refreshes every 5 seconds.

macOS lets only the process that blocks sleep stop blocking it, so the first action of a row ends a process instead. Except for Coffee's own session, it asks for confirmation:

- **Decaffeinate** stops Coffee's own session, with the same schedule rules as the Decaffeinate command.
- **Stop Caffeinate Process** stops only `caffeinate`. Whatever started it keeps running, and may start `caffeinate` again.
- **Quit** asks an app to quit, as its own Quit menu item does, so it can still ask you to save changes.
- **Stop** asks any other process to exit. Coffee never forces one: if it stays, use **Open Activity Monitor**.

The action is missing for processes of other users, including root, for Raycast, and for macOS's own services, which macOS would restart right away. To stop one of those from blocking sleep, turn off the feature it names as the reason, such as Handoff in System Settings.

### 12. **Battery Limit**

On a MacBook, choose a **Battery Limit** to keep Coffee from draining the battery. When the charge falls below the limit, Coffee stops its session, and it doesn't start a new one while the limit applies. If you start Coffee below the limit, it tells you instead of starting. Schedules wait until the limit no longer applies. **Start caffeination when Raycast starts** is skipped until the next time Raycast starts. Turn on **Ignore Battery Limit on power adapter** to let Coffee run below the limit while the power adapter is connected.

Coffee checks the battery about once a minute while the _Caffeinate Status_ or _Caffeinate Status Menu Bar_ command is enabled. Processes that Coffee didn't start keep running. macOS only.

### 13. **Start on Power Adapter**

Turn on **Start caffeination when power adapter is connected** to start an indefinite session whenever you plug in your Mac and Coffee is off. A running session stays as it is. Nothing starts if the adapter was already connected when Raycast started or your Mac went to sleep, or while the Battery Limit applies. Like the Battery Limit, this needs _Caffeinate Status_ or _Caffeinate Status Menu Bar_ enabled and can take about a minute to react. macOS only.

### 14. **Allow Display Sleep When Locked**

On macOS, **Prevent display sleep** also keeps the display on while the screen is locked. Enable **Allow display sleep when locked** to let it sleep after the delay set in **System Settings > Lock Screen**, unless another app keeps the display awake. Coffee checks about every 15 seconds, using a small `sh` process named `coffee-display-sleep` that runs alongside its session. The preference applies to sessions started after you change it and is not supported on Windows.

## Development

Run `npm run check` for the test suite, TypeScript checking, and source/test linting. `npm run lint` additionally runs Raycast's extension validation. The Windows native bridge also requires a Windows-target Rust compilation check; release packaging from macOS requires `cargo-xwin` and the Windows build dependencies.
