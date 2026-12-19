# Pods Control

Control AirPods and Beats listening modes (Off, Transparency, Adaptive, Noise Cancellation) along with Conversation Awareness from Raycast.

## Requirements

- A computer running macOS.
- AirPods, alternatively Beats headphones exposing those controls under macOS. Consult the [compatibility matrix](https://github.com/raulgg/pods-control/blob/HEAD/docs/compatibility.md) covering tested models. Available features depend on your model and firmware.
- The [pods-control CLI](https://github.com/raulgg/pods-control), version 0.5.0 or later. You can install it from Raycast.

## Get started

1. Connect your AirPods or Beats to your Mac.
2. Launch **Manage CLI** then complete its sequence so the CLI gets installed. Homebrew plus Apple's developer tools get verified beforehand.
3. Within Raycast's extension settings, activate optional commands and enable whichever listening modes **Cycle Listening Mode** should employ.
4. Assign hotkeys to the commands you use most, for example **Cycle Listening Mode**. By default, it alternates between Transparency and Noise Cancellation on devices that support both.
5. To add the widget, open **Manage Widgets** and choose **Pods Status**.

## Commands

| Command                           | What it does                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Set to Noise Cancellation**     | Sets listening mode to Noise Cancellation.                                                                                     |
| **Set to Transparency**           | Sets listening mode to Transparency.                                                                                           |
| **Set to Adaptive**               | Sets listening mode to Adaptive.                                                                                               |
| **Set to Off**                    | Sets listening mode to Off.                                                                                                    |
| **Cycle Listening Mode**          | Cycle through the listening modes you enable in the command's preferences. Skips modes your device does not support.           |
| **Toggle Conversation Awareness** | Turn Conversation Awareness On and Off. Requires a device that supports the feature.                                           |
| **Refresh Pods Status**           | Reads the device so command subtitles and the Pods Status widget show the confirmed listening mode and Conversation Awareness. |
| **Manage CLI**                    | Install, update, or repair the CLI. Every screen outlines the following action and supplies it.                                |

### Turn on Set to Adaptive and Set to Off

**Set to Adaptive** and **Set to Off** are disabled by default. Enable them in Raycast settings if you want dedicated shortcuts. Adaptive requires a compatible model. For Off, also turn on **Off Listening Mode** in your device settings.

### Choose which modes to cycle through

In the preferences for **Cycle Listening Mode**, select at least two options under **Modes to Cycle Through**. These choices are independent of the individual **Set** commands.

The order is Off → Transparency → Adaptive → Noise Cancellation, then back to the start. Cycling skips modes you haven't selected and modes your device does not support.

### See the confirmed state at a glance

After a change, look for a confirmation such as **Set to Noise Cancellation ●**. Raycast can show it as a toast or, when the window is closed, a HUD.

**Cycle Listening Mode**, **Toggle Conversation Awareness**, plus **Refresh Pods Status** surface the macOS-confirmed state inside their subtitles. Activate the background refresh in the **Refresh Pods Status** command to automatically refresh those subtitles every minute.

## Pods Status widget

Open **Manage Widgets** in Raycast and add **Pods Status**.

### What the card shows

The card shows the device's name, then its confirmed **Listening Mode** and **Conversation Awareness**, one row each. Hover over a row's icon to see which feature it shows. A feature's row is left out if your device doesn't support that feature.

- **Unavailable**: macOS doesn't expose that feature right now. For Conversation Awareness, check that your AirPods or Beats are the audio output.
- **A clock at the end of a row**: the value may be out of date, because the latest read failed or Refresh Pods Status is turned off. Hover over the clock to see when the value was confirmed and why.
- **—**: there's no confirmed value yet, or the latest read failed and there's no earlier value to show.

If no device is connected, or several are, the card shows **Not connected** or **Multiple devices** instead, with a row that opens **Bluetooth Settings**. If the CLI isn't installed or Refresh Pods Status is turned off, the card says so, with a row that opens **Manage CLI** or **Extension Settings**.

When Raycast refreshes the card, it has **Refresh Pods Status** read the device in the background, unless a read finished in the last 10 seconds, so keep that command turned on.

### Actions

Click the **Listening Mode** row to run **Cycle Listening Mode**, or the **Conversation Awareness** row to run **Toggle Conversation Awareness**. Each command uses its own preferences and shows its usual toast or HUD. Click the device's name to open **Bluetooth Settings**. Press ⌘K on the card to see every action.

**Refresh Pods Status** reads the device again. If that command is turned off, the card offers **Open Extension Settings** instead, so you can turn it back on. A row showing **Unavailable** or **—** offers **Refresh Pods Status** instead of changing the feature, or **Open Extension Settings** when that command is turned off.

## Preferences

| Preference                 | Command              | Description                                                                                                                             |
| -------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **CLI Path**               | Extension            | Complete path toward the `pods-control` binary. Leave it empty to detect the CLI automatically. A supplied path supersedes detection.   |
| **Modes to Cycle Through** | Cycle Listening Mode | Checkboxes covering Off, Transparency, Adaptive, and Noise Cancellation. Enable at least two. Off and Adaptive are disabled by default. |

## Troubleshooting

### CLI not installed

Open **Manage CLI** from Raycast or click **CLI not installed** on the widget. If you choose **Install with Homebrew**, keep Raycast running. Installation can take several minutes. Run your original command again afterward.

Already installed? Check **CLI Path** in the extension preferences. Leave it blank for automatic detection, or enter the full path to the executable. **Manage CLI** also suggests repairs for incomplete or unlinked Homebrew installs. After a repair, choose **Refresh**.

### "Not connected"

**Refresh Pods Status** and the Pods Status widget report **Not connected** if no AirPods or Beats are connected, or **Multiple devices** if several are. Open **Bluetooth Settings** and connect just the pair you want to control. The extension does not choose between devices.

### Adaptive or Conversation Awareness is not supported

Whether Adaptive or Conversation Awareness is supported depends on your device's model and firmware. Check the [compatibility matrix](https://github.com/raulgg/pods-control/blob/HEAD/docs/compatibility.md). No extension setting adds support your model does not have. If cycling fails, make sure your device supports at least two of the modes you selected.

### "Off was not set"

**Off was not set** means macOS did not confirm Off.

1. Open AirPods or Beats settings on your Mac then turn on Off Listening Mode.
2. Activate **Set to Off** inside Raycast's extension settings, enable Off in **Modes to Cycle Through**, or do both.

The CLI caches whether Off Listening Mode is on. See its [note on cached Off availability](https://github.com/raulgg/pods-control/blob/HEAD/docs/cli.md#cached-allow-off-availability).

If you don't want to use Off Listening Mode, turn it off under **Modes to Cycle Through** and turn off **Set to Off**.

### Commands stopped working after a macOS update

Open **Manage CLI** to check for updates. If prompted, install Apple's developer tools and choose **Refresh**. For a Homebrew install, choose **Update with Homebrew**. For a source install, use **Copy Source Install Command** and run the command in Terminal. A completed install never proves device support.

## Report a bug

Open an issue in the [development repository](https://github.com/raulgg/raycast-extension-pods-control/issues). When the fault clearly sits in the CLI or your device, file it inside the [pods-control CLI repository](https://github.com/raulgg/pods-control/issues) instead. Once a command fails, pick **Copy Error** on its toast. Read the copied text before you include it. It can include output from the CLI.

## Privacy and security

The extension runs the CLI on your Mac and saves the last confirmed state and device name there so the widget can display them between reads. No analytics are ever gathered. Private macOS audio interfaces plus a companion library that tweaks an entitlement check within its own process get used by the CLI. Accessibility permission and elevated privileges remain unnecessary. Those interfaces may shift with any macOS update from Apple. Consult the CLI's [security and trust model](https://github.com/raulgg/pods-control/blob/HEAD/SECURITY.md) prior to installation. A small local cache is retained by the CLI, documented in its [reference](https://github.com/raulgg/pods-control/blob/HEAD/docs/cli.md#cached-allow-off-availability).
