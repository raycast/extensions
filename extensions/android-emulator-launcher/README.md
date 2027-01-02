# Android Emulator Launcher

Search Android Virtual Devices (AVDs) and launch them without leaving Raycast. The extension also detects emulators that are already running and lets you switch directly to their window.

## Features

- **Search AVDs** — lists the AVDs returned by `emulator -list-avds` and filters them as you type.
- **Running state** — running emulators are marked with a green Running tag, sorted to the top and refreshed automatically every 4 seconds (⌘R for manual refresh).
- **Launch** — press Enter on a stopped emulator to start it with your configured startup flags.
- **Switch window** — press Enter on a running emulator to raise its window. This works with multiple emulators running at once.
- **Recent first** — the most recently launched AVDs are shown first among emulators with the same status.

## Requirements

- macOS.
- Android SDK with the Android Emulator and adb. Installing Android Studio is the simplest way to get these.
- At least one AVD created in Android Studio's Device Manager (or with `avdmanager`).

## Setup

Install the extension and run **Launch Android Emulator** from Raycast.

The emulator binary is auto-detected from:

1. `ANDROID_HOME/emulator/emulator`
2. `ANDROID_SDK_ROOT/emulator/emulator`
3. `~/Library/Android/sdk/emulator/emulator`
4. `~/Android/Sdk/emulator/emulator`
5. `/opt/homebrew/share/android-commandlinetools/emulator/emulator`
6. `/usr/local/share/android-commandlinetools/emulator/emulator`
7. `emulator` on your `PATH`

If the binary is installed elsewhere, set **Emulator Binary Path** in the extension preferences. `adb` is looked up in the same Android SDK's `platform-tools` folder, then `ANDROID_HOME`/`ANDROID_SDK_ROOT`, then your `PATH`.

## Preferences

| Preference           | Description                                                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Emulator Binary Path | Path to the emulator binary. Leave empty to use auto-detection.                                                                                 |
| Startup Flags        | Optional space-separated flags passed to the emulator when it is launched. Empty by default (for example, `-no-audio -no-boot-anim -gpu host`). |

## Permissions

Switching to an emulator window uses the macOS Accessibility API. On first use, allow Raycast in **System Settings → Privacy & Security → Accessibility**. Launching emulators does not require this permission.

## Troubleshooting

- **Emulator binary not found** — verify the path to the Android Emulator binary or set the **Emulator Binary Path** preference.
- **No AVDs found** — create an AVD in Android Studio and make sure `emulator -list-avds` prints its name.
- **Cannot switch to an emulator window** — grant Raycast Accessibility permission and make sure the emulator window is not minimized.

## License

MIT
