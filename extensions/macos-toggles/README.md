# macOS Toggles

Change one Mac setting at a time from Raycast. Search for a command such as **Toggle Mono Audio** or give it a hotkey in Raycast Settings → Extensions. Each command runs immediately. Run it again to switch back.

After each change, a separate process reads the setting again. The HUD shows the confirmed state, for example **Mono Audio On**. If the change cannot be confirmed, check System Settings before running the command again.

## Commands

The links in the last column open Apple’s guide to the corresponding option. The paths start in System Settings. Labels can vary by macOS version.

### Audio and speech

| Command | System Settings | Option |
| --- | --- | --- |
| Toggle Mono Audio | Accessibility → Audio | [Play stereo audio as mono](https://support.apple.com/guide/mac-help/unac611/mac) |
| Toggle Audio Descriptions | Accessibility → Audio Descriptions | [Play audio descriptions when available](https://support.apple.com/guide/mac-help/mchl2a14f1c5/mac) |
| Toggle Background Sounds Auto-Stop | Accessibility → Audio → Background Sounds | [Turn off background sounds when your Mac is not in use](https://support.apple.com/guide/mac-help/mchl3061cdc6/mac) |
| Toggle Screen Flash Alerts | Accessibility → Audio | [Flash the screen when an alert sound occurs](https://support.apple.com/guide/mac-help/unac611/mac) |
| Toggle Speak Selection Shortcut | Accessibility → Read & Speak | [Speak selection](https://support.apple.com/guide/mac-help/change-read-speak-settings-for-accessibility-spch638/mac) |
| Toggle Spoken Announcements | Accessibility → Read & Speak | [Speak announcements](https://support.apple.com/guide/mac-help/change-read-speak-settings-for-accessibility-spch638/mac) |

### Captions and subtitles

| Command | System Settings | Option |
| --- | --- | --- |
| Toggle Closed Caption Preference | Accessibility → Captions | [Prefer closed captions and SDH](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac) |
| Toggle Subtitles When Muted | Accessibility → Captions | [Show when muted](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac) |
| Toggle Subtitles on Skip Back | Accessibility → Captions | [Show on skip back](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac) |
| Toggle Subtitles for Other Languages | Accessibility → Captions | [Show automatically when languages don’t match](https://support.apple.com/guide/mac-help/mchlc1cb8d54/mac) |

### Display and motion

| Command | System Settings | Option |
| --- | --- | --- |
| Toggle Animated Image Autoplay | Accessibility → Motion | [Auto-play animated images](https://support.apple.com/guide/mac-help/mchla3c4f1da/mac) |
| Toggle Dim Flashing Lights | Accessibility → Motion | [Dim flashing lights](https://support.apple.com/guide/mac-help/mchlc03f57a1/mac) |
| Toggle Non-Blinking Cursor | Accessibility → Motion | [Prefer non-blinking cursor](https://support.apple.com/guide/mac-help/mchla3c4f1da/mac) |
| Toggle Horizontal Text Preference | Accessibility → Display | [Prefer horizontal text](https://support.apple.com/guide/mac-help/unac089/mac) |
| Toggle Menu Bar Background | Menu Bar | [Show menu bar background](https://support.apple.com/guide/mac-help/mchlad96d366/mac) |

### Keyboard and typing

| Command | System Settings | Option |
| --- | --- | --- |
| Toggle Inline Predictive Text | Keyboard → Text Input → Edit | [Show inline predictive text](https://support.apple.com/guide/mac-help/mchlp2299/mac) |
| Toggle Zoom Keyboard Shortcuts | Accessibility → Zoom | [Use keyboard shortcuts to zoom](https://support.apple.com/guide/mac-help/mchl779716b8/mac) |
| Toggle Sticky Keys | Accessibility → Keyboard | [Sticky Keys](https://support.apple.com/guide/mac-help/mchlae61a6de/mac) |
| Toggle Five-Shift Shortcut | Accessibility → Keyboard → Sticky Keys options | [Press the Shift key five times to toggle Sticky Keys](https://support.apple.com/guide/mac-help/mchlae61a6de/mac) |
| Toggle Five-Option Shortcut | Accessibility → Pointer Control → Mouse Keys options | [Press the Option key five times to toggle Mouse Keys](https://support.apple.com/guide/mac-help/unac899/mac) |

### Mouse and trackpad

| Command | System Settings | Option |
| --- | --- | --- |
| Toggle Shake to Locate | Accessibility → Display → Pointer | [Shake mouse pointer to locate](https://support.apple.com/guide/mac-help/unac089/mac) |
| Toggle Spring-Loaded Folders | Accessibility → Pointer Control | [Spring-loading](https://support.apple.com/guide/mac-help/unac899/mac) |
| Toggle Mouse Scroll Inertia | Accessibility → Pointer Control → Mouse Options | [Use inertia when scrolling](https://support.apple.com/guide/mac-help/unac899/mac) |
| Toggle Trackpad Scroll Inertia | Accessibility → Pointer Control → Trackpad Options | [Use inertia when scrolling](https://support.apple.com/guide/mac-help/unac899/mac) |
| Toggle Trackpad Scrolling | Accessibility → Pointer Control → Trackpad Options | [Use trackpad for scrolling](https://support.apple.com/guide/mac-help/unac899/mac) |

### Windows and documents

| Command | System Settings | Option |
| --- | --- | --- |
| Toggle Edge Drag Tiling | Desktop & Dock → Windows | [Drag windows to left or right edge of screen to tile](https://support.apple.com/guide/mac-help/mchl118087b0/mac) |
| Toggle Menu Bar Window Fill | Desktop & Dock → Windows | [Drag windows to menu bar to fill screen](https://support.apple.com/guide/mac-help/mchl118087b0/mac) |
| Toggle Option-Drag Tiling | Desktop & Dock → Windows | [Hold ⌥ key while dragging windows to tile](https://support.apple.com/guide/mac-help/mchl118087b0/mac) |
| Toggle Document Save Prompts | Desktop & Dock → Windows | [Ask to keep changes when closing documents](https://support.apple.com/guide/mac-help/mchlp1119/mac) |
| Toggle Close Windows on Quit | Desktop & Dock → Windows | [Close windows when quitting an application](https://support.apple.com/guide/mac-help/mchlp1119/mac) |

## Before you toggle

- **Screen Flash Alerts** makes the screen flash when macOS plays an alert sound. The command sends no test alert. **Dim Flashing Lights** requires Apple silicon and supported video. It may miss some flashes.
- **Zoom Keyboard Shortcuts** controls the keyboard shortcut for screen zoom. Zoom out before disabling the shortcuts. **Five-Shift Shortcut** and **Five-Option Shortcut** change the shortcuts for Sticky Keys and Mouse Keys independently of the features themselves.
- **Shake to Locate** controls whether a quick shake enlarges the pointer. You can turn it off while recording or drawing. **Trackpad Scrolling** controls two-finger scrolling. Run it again to restore scrolling. Inertia depends on the device and driver.
- **Background Sounds Auto-Stop** changes what happens when the screen locks, the screen saver starts or the Mac sleeps. It leaves playback and volume alone. Captions and audio descriptions depend on the player and available tracks.
- **Inline Predictive Text** requires macOS 14 or later. The three window tiling gestures require macOS 15 or later and **Displays have separate Spaces**. **Menu Bar Background** requires macOS 26 or later.
- **Document Save Prompts** lets supported apps ask whether to keep edits. When it is off, they may save automatically. **Close Windows on Quit** controls window restoration on future launches. Neither command opens or closes documents or apps.

## How it works

One Swift helper handles all 30 commands locally. It uses macOS preferences and checks for the required system functions or methods at runtime. Some are private APIs that may change in a macOS update. If a setting is unavailable, the command reports an error. No account, network connection or background service is required.
