# MonitorControl - Brightness & Volume

Adjust an external display with [MonitorControl](https://github.com/MonitorControl/MonitorControl) on macOS. Keep your MonitorControl keyboard scale, on-screen display, and DDC/CI setup, assign independent Raycast hotkeys for each direction, or adjust a level with the arrow keys. No additional DDC command-line tool is required.

## Setup

1. Install [MonitorControl](https://github.com/MonitorControl/MonitorControl/releases/latest). Verify that its sliders and the standard media keys control your display. Commands start MonitorControl in the background if necessary.
2. In **System Settings → Privacy & Security → Accessibility**, enable MonitorControl to handle media keys and Raycast to send them. If prompted, grant access and retry.
3. In **MonitorControl → Settings → Keyboard**, enable standard media keys (alone or with custom shortcuts). With multiple displays, choose the screen under the pointer for brightness and volume. Place the pointer on the intended display before opening a slider.
4. For volume and mute, select the monitor in **System Settings → Sound → Output**. The extension checks that the default HDMI or DisplayPort output name matches the display. Headphones, other transports, and mismatched names are blocked.

## Commands

| Command             | Action                                       |
| ------------------- | -------------------------------------------- |
| Increase Brightness | Raise brightness by the configured step.     |
| Decrease Brightness | Lower brightness by the configured step.     |
| Increase Volume     | Raise speaker volume by the configured step. |
| Decrease Volume     | Lower speaker volume by the configured step. |
| Toggle Mute         | Mute or unmute the display speakers.         |
| Brightness Slider   | Show and adjust display brightness.          |
| Volume Slider       | Show and adjust speaker volume.              |

In **Raycast Settings → MonitorControl**, above the Commands list, set **Brightness Step Size (%)** (default `6.25`) and **Volume Step Size (%)** (default `5`) independently. Each applies to that control's increase and decrease commands and slider. Enter a percentage above 0 and up to 100, such as `5`, `10%`, or `12,5`. Toggle Mute is independent.

For faster brightness changes, turn off **Enable smooth brightness transitions** in MonitorControl settings. This affects all brightness changes, including those made outside Raycast. The extension sends each brightness step as soon as the previous one is confirmed. Large adjustments can still take more than one display update.

For DDC monitors, the extension chooses the closest multiple of a standard (6.25%) or fine (1%) key step. For example, `5` uses five fine steps, and `12.5` uses two standard steps. Option and Shift are applied to the media events when needed, without changing MonitorControl settings. MonitorControl may snap standard steps to its grid. Software-only displays may use a different scale. A multi-step adjustment stops at a limit or if a step cannot be confirmed. Earlier steps may already have taken effect.

## Sliders

Use **←** and **→** to adjust by the configured step, **⌘ R** to reload the display under the pointer, and **Return** to close. The slider shows the planned step after rounding. Use **⌘ K → Open Extension Preferences** to change it, then reopen the slider.

Hold an arrow for repeated adjustments. Input received during an adjustment is ignored, including rapid taps. No repeats are queued. A step already in progress can finish after release. The preview updates immediately, then shows the reported value or returns to the last confirmed value on error. After an error, press **⌘ R** to verify the level and resume adjustments.

Reload waits for an active slider adjustment to finish. If a separate command is already adjusting the display, wait for it to finish and try again. Overlapping adjustments are never queued.

## Safety and limitations

- MonitorControl has no dedicated scripting interface. The extension sends **global macOS media keys**. If MonitorControl stops intercepting them or the audio route changes, macOS may handle a key itself. Keep the output and pointer stable during an adjustment. An unconfirmed key is never automatically resent.
- The extension reads MonitorControl's internal display preferences, the pointer location, and, for audio, the default output's identifier, name, and transport. These checks run locally. The extension has no analytics and sends no display or audio data to a server.
- A slider checks the display ID before adjusting. Built-in and mirrored screens, ambiguous display records, and multi-screen modes that cannot identify a single target are blocked. With multiple displays, use pointer selection. Audio commands require a unique display name.
- The percentage reflects MonitorControl's saved state, which can differ from the hardware. Changes to MonitorControl's preference format can prevent verification.

## Troubleshooting

- **Could Not Verify Display:** Check the keyboard target, turn off mirroring, and verify the control is enabled in MonitorControl. Adjust it once there to initialize the saved value, then reload.
- **Check Sound Output:** Check the selected output and display names. Some docks and USB audio devices report a different transport or name and cannot be verified.
- **MonitorControl Did Not Respond:** Check Accessibility for both apps, standard media keys, and the display's DDC/CI setting. Check the current level before trying again.
