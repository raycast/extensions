# Scrcpy

Mirror android device screen with the GREAT [scrcpy](https://github.com/Genymobile/scrcpy#physical-keyboard-simulation-hid) tool.

Everything from scrcpy with neat GUI provided by Raycast! Plug in your android phone and start mirror with one click.

## Setup

> Tested in macos only!

1. Prepare [scrcpy](https://github.com/Genymobile/scrcpy#physical-keyboard-simulation-hid) and [adb](https://developer.android.com/studio/releases/platform-tools)
2. Provide path of scrcpy and adb in extension preference (you can get it with `which adb` `which scrcpy` if it's already available in your login shell)
3. Select a connected device or enter its IPv4 address in **TCP/IP Address**. For wireless debugging, pair the device with ADB first and use its connection port, for example `192.168.1.20:39551`. An address overrides the serial. Leave the address blank for USB.
4. **More options** accepts scrcpy arguments such as `--window-title="My phone"`. Shell commands and variable expansion are disabled.

Contributions and merging are more than welcomed without author's acceptance