# Amphetamine

Keep your Mac awake from the keyboard with [Amphetamine](https://apps.apple.com/app/amphetamine/id937984704). Start a session for an hour, until a set time or indefinitely, without opening the menu bar.

## Commands

- **Start New Session**: Starts a session with your default settings.
- **Quick Start Session**: Type a duration inline. Leave every field empty for a session with no time limit.
- **Configure New Session**: Enter a positive whole number of minutes or hours, or choose an end time. Leave the duration blank to use Amphetamine’s default session.
- **Get Remaining Time**: Shows how long the current session has left.
- **End Current Session**: Ends the current session.

## Setup

Install Amphetamine from the Mac App Store first. This extension controls it.

## Widget

Run **Manage Widgets** in Raycast and add **Amphetamine Session**. Click the widget or press **Enter** to start a session. The default is 30 minutes. Click again to end it. The widget also tracks sessions started in Amphetamine.

![Raycast Root Search with the Amphetamine countdown on the right](media/widget-root-search.jpg)

| Custom default | Timed session | Indefinite session |
| --- | --- | --- |
| ![Start for 45 minutes](media/widget-idle.png) | ![Countdown and end time](media/widget-timed.png) | ![Keeping awake indefinitely](media/widget-indefinite.png) |

- **Change the default** — Open **Configure Widget** and pick 15 minutes, 30 minutes, 1 hour, or indefinitely. For another duration, choose **Custom** and enter a whole number of minutes, such as `45`. This setting only affects the widget.
- **Choose a duration once** — With the widget idle, right-click it or press **⌘K**. Pick a preset or choose **Custom Duration…** to enter minutes, hours, or an end time. This leaves both the widget default and the saved values in **Configure New Session** unchanged.

<details>
<summary>Widget settings and actions</summary>

![Setting a 45-minute default in Configure Widget](media/widget-settings.png)

![Choosing a preset or a one-off custom duration from the action menu](media/widget-presets.png)

</details>

If macOS asks, allow Raycast to control Amphetamine in **System Settings → Privacy & Security → Automation**. Ending a trigger-based session leaves the trigger enabled, so Amphetamine may start it again.

## Preferences

- **Allow the display to sleep during the session** (Quick Start Session): keeps your Mac awake but lets the screen turn off.
